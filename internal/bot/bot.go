// Package bot implements Liza's sales/access bot.
//
// Telegram allows selling digital goods inside bots only for Stars, so the
// payment itself happens on the acquirer's page. Two modes:
//
//   - manual (no payment provider): "Buy" opens Course.PayURL, the customer
//     presses "I paid", an admin confirms and the bot sends the invite;
//   - acquiring (payment.Provider set): the bot creates an invoice, the
//     provider's webhook calls OnPayment and access is granted automatically.
//
// Access is a single-use invite link to the course's private channel.
// Interface strings come from i18n, course texts from the catalog; both are
// localized per user (Telegram app language, or chosen via /lang).
package bot

import (
	"context"
	"fmt"
	"html"
	"log"
	"strconv"
	"strings"
	"time"

	"github.com/alexapps/liza-fit/internal/catalog"
	"github.com/alexapps/liza-fit/internal/i18n"
	"github.com/alexapps/liza-fit/internal/payment"
	"github.com/alexapps/liza-fit/internal/store"
	tg "github.com/alexapps/liza-fit/internal/telegram"
)

// API is the subset of the Telegram client the bot needs (faked in tests).
type API interface {
	SendMessage(ctx context.Context, chatID int64, text string, kb *tg.InlineKeyboard) error
	AnswerCallback(ctx context.Context, id, text string) error
	CreatePersonalInvite(ctx context.Context, chatID int64, name string, ttl time.Duration) (string, error)
	ApproveJoinRequest(ctx context.Context, chatID, userID int64) error
	RemoveMember(ctx context.Context, chatID, userID int64) error
}

type Bot struct {
	api    API
	cat    *catalog.Catalog
	store  *store.Store
	tr     *i18n.Bundle
	pay    payment.Provider // nil = manual mode
	admins map[int64]bool
	ttl    time.Duration
}

func New(api API, cat *catalog.Catalog, st *store.Store, tr *i18n.Bundle, admins []int64) *Bot {
	m := map[int64]bool{}
	for _, a := range admins {
		m[a] = true
	}
	return &Bot{api: api, cat: cat, store: st, tr: tr, admins: m, ttl: 48 * time.Hour}
}

// WithPayments enables automatic payments through an acquiring provider.
func (b *Bot) WithPayments(p payment.Provider) *Bot { b.pay = p; return b }

func (b *Bot) Handle(ctx context.Context, u tg.Update) {
	var err error
	switch {
	case u.Message != nil && u.Message.From != nil:
		err = b.onMessage(ctx, u.Message)
	case u.CallbackQuery != nil:
		err = b.onCallback(ctx, u.CallbackQuery)
	case u.ChatJoinRequest != nil:
		err = b.onJoinRequest(ctx, u.ChatJoinRequest)
	}
	if err != nil {
		log.Printf("update %d: %v", u.UpdateID, err)
	}
}

// Commands returns the "/" menu for a language (registered at startup).
func (b *Bot) Commands(lang string) []tg.BotCommand {
	return []tg.BotCommand{
		{Command: "start", Description: b.tr.T(lang, "cmd.start")},
		{Command: "lang", Description: b.tr.T(lang, "cmd.lang")},
	}
}

// ---------- localization helpers ----------

// lang picks the user's language: explicit choice, else Telegram app language.
func (b *Bot) lang(u tg.User) string {
	if l := b.store.Lang(u.ID); l != "" && b.tr.Has(l) {
		return l
	}
	return b.tr.Match(u.LanguageCode)
}

// langOf is used when only the user id is known (admin actions, webhooks).
func (b *Bot) langOf(uid int64) string {
	if l := b.store.Lang(uid); l != "" && b.tr.Has(l) {
		return l
	}
	return b.tr.Default()
}

func (b *Bot) txt(lang string, t catalog.Text) string { return t.In(lang, b.cat.DefaultLang) }

func (b *Bot) title(lang string, c catalog.Course) string { return b.txt(lang, c.Title) }

func (b *Bot) priceLabel(lang string, c catalog.Course) string {
	if c.AmountUAH > 0 {
		return b.tr.T(lang, "money", c.AmountUAH)
	}
	return b.txt(lang, c.Price)
}

// ---------- keyboards ----------

func btn(text, data string) tg.InlineButton       { return tg.InlineButton{Text: text, CallbackData: data} }
func link(text, url string) tg.InlineButton       { return tg.InlineButton{Text: text, URL: url} }
func row(bs ...tg.InlineButton) []tg.InlineButton { return bs }

var numbers = []string{"1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣"}

func (b *Bot) back(lang string) []tg.InlineButton { return row(btn(b.tr.T(lang, "btn.menu"), "menu")) }

func (b *Bot) welcome(lang string) (string, *tg.InlineKeyboard) {
	text := b.txt(lang, b.cat.Welcome) + "\n\n" + b.tr.T(lang, "menu.previews")
	kb := &tg.InlineKeyboard{}
	for i, c := range b.cat.Courses {
		n := "▫️"
		if i < len(numbers) {
			n = numbers[i]
		}
		kb.Rows = append(kb.Rows, row(btn(b.tr.T(lang, "btn.preview_n", n, b.title(lang, c)), "c:"+c.ID)))
	}
	if b.cat.FreeChannelURL != "" {
		kb.Rows = append(kb.Rows, row(link(b.tr.T(lang, "btn.free_channel"), b.cat.FreeChannelURL)))
	}
	kb.Rows = append(kb.Rows,
		row(btn(b.tr.T(lang, "btn.groups"), "groups")),
		row(btn(b.tr.T(lang, "btn.personal"), "personal")),
	)
	if b.cat.SiteURL != "" {
		kb.Rows = append(kb.Rows, row(link(b.tr.T(lang, "btn.site"), b.cat.SiteURL)))
	}
	if len(b.tr.Langs()) > 1 {
		kb.Rows = append(kb.Rows, row(btn(b.tr.T(lang, "btn.lang"), "lang")))
	}
	return text, kb
}

func (b *Bot) courseCard(lang string, c catalog.Course, userID int64) (string, *tg.InlineKeyboard) {
	parts := []string{b.txt(lang, c.Description)}
	if p := b.txt(lang, c.Price); p != "" {
		parts = append(parts, b.tr.T(lang, "card.price", html.EscapeString(p)))
	}
	kb := &tg.InlineKeyboard{}
	if c.PreviewURL != "" {
		kb.Rows = append(kb.Rows, row(link(b.tr.T(lang, "btn.watch_preview"), c.PreviewURL)))
	}
	switch {
	case c.Waitlist:
		parts = append(parts, b.tr.T(lang, "card.soon"))
		kb.Rows = append(kb.Rows, row(btn(b.tr.T(lang, "btn.waitlist"), "wait:"+c.ID)))
		if b.cat.FreeChannelURL != "" {
			kb.Rows = append(kb.Rows, row(link(b.tr.T(lang, "btn.free_channel"), b.cat.FreeChannelURL)))
		}
	case b.store.HasAccess(userID, c.ID):
		parts = append(parts, b.tr.T(lang, "card.has_access"))
		kb.Rows = append(kb.Rows, row(btn(b.tr.T(lang, "btn.resend"), "link:"+c.ID)))
	case b.pay != nil && c.AmountUAH > 0:
		kb.Rows = append(kb.Rows, row(btn(b.tr.T(lang, "btn.buy", b.priceLabel(lang, c)), "buy:"+c.ID)))
	case c.PayURL != "":
		kb.Rows = append(kb.Rows,
			row(link(b.tr.T(lang, "btn.buy", b.priceLabel(lang, c)), c.PayURL)),
			row(btn(b.tr.T(lang, "btn.paid"), "paid:"+c.ID)),
		)
	default:
		kb.Rows = append(kb.Rows, row(link(b.tr.T(lang, "btn.write_liza"), b.cat.PersonalURL)))
	}
	kb.Rows = append(kb.Rows, b.back(lang))
	return strings.Join(parts, "\n\n"), kb
}

func (b *Bot) langPicker() *tg.InlineKeyboard {
	kb := &tg.InlineKeyboard{}
	for _, l := range b.tr.Langs() {
		kb.Rows = append(kb.Rows, row(btn(b.tr.T(l, "lang.name"), "setlang:"+l)))
	}
	return kb
}

// ---------- handlers ----------

func displayName(u tg.User) string {
	return strings.TrimSpace(u.FirstName + " " + u.LastName)
}

func (b *Bot) onMessage(ctx context.Context, m *tg.Message) error {
	from := *m.From
	text := strings.TrimSpace(m.Text)
	cmd, arg, _ := strings.Cut(text, " ")
	cmd, _, _ = strings.Cut(cmd, "@") // /start@coach_liz_bot
	arg = strings.TrimSpace(arg)
	if err := b.store.Touch(from.ID, displayName(from), from.Username); err != nil {
		return err
	}

	if b.admins[from.ID] {
		if handled, err := b.adminCommand(ctx, m.Chat.ID, cmd, arg); handled {
			return err
		}
	}

	lang := b.lang(from)
	switch cmd {
	case "/lang":
		return b.api.SendMessage(ctx, m.Chat.ID, b.tr.T(lang, "lang.choose"), b.langPicker())
	case "/start":
		// Deep link from the site / Instagram: t.me/<bot>?start=pilates
		if c, ok := b.cat.Course(arg); ok {
			if c.Waitlist {
				return b.joinWaitlist(ctx, m.Chat.ID, from, c)
			}
			t, kb := b.courseCard(lang, c, from.ID)
			return b.api.SendMessage(ctx, m.Chat.ID, t, kb)
		}
	}
	t, kb := b.welcome(lang)
	return b.api.SendMessage(ctx, m.Chat.ID, t, kb)
}

func (b *Bot) onCallback(ctx context.Context, q *tg.CallbackQuery) error {
	if q.Message == nil {
		return b.api.AnswerCallback(ctx, q.ID, "")
	}
	chatID := q.Message.Chat.ID
	action, arg, _ := strings.Cut(q.Data, ":")
	_ = b.api.AnswerCallback(ctx, q.ID, "")
	lang := b.lang(q.From)

	switch action {
	case "menu":
		t, kb := b.welcome(lang)
		return b.api.SendMessage(ctx, chatID, t, kb)
	case "lang":
		return b.api.SendMessage(ctx, chatID, b.tr.T(lang, "lang.choose"), b.langPicker())
	case "setlang":
		if !b.tr.Has(arg) {
			return nil
		}
		if err := b.store.SetLang(q.From.ID, arg); err != nil {
			return err
		}
		t, kb := b.welcome(arg)
		return b.api.SendMessage(ctx, chatID, b.tr.T(arg, "lang.set")+"\n\n"+t, kb)
	case "c":
		c, ok := b.cat.Course(arg)
		if !ok {
			return nil
		}
		t, kb := b.courseCard(lang, c, q.From.ID)
		return b.api.SendMessage(ctx, chatID, t, kb)
	case "groups", "personal":
		text := b.txt(lang, b.cat.Groups)
		if action == "personal" {
			text = b.txt(lang, b.cat.Personal)
		}
		return b.api.SendMessage(ctx, chatID, text, &tg.InlineKeyboard{Rows: [][]tg.InlineButton{
			row(link(b.tr.T(lang, "btn.write_liza"), b.cat.PersonalURL)), b.back(lang)}})
	case "wait":
		if arg == "" {
			arg = "core" // buttons sent by older versions
		}
		c, ok := b.cat.Course(arg)
		if !ok {
			return nil
		}
		return b.joinWaitlist(ctx, chatID, q.From, c)
	case "buy":
		return b.onBuy(ctx, chatID, q.From, arg)
	case "paid":
		return b.onPaidClaim(ctx, chatID, q.From, arg)
	case "link":
		c, ok := b.cat.Course(arg)
		if !ok || !b.store.HasAccess(q.From.ID, c.ID) {
			return nil
		}
		return b.sendAccess(ctx, q.From.ID, c)
	case "ok", "no":
		if !b.admins[q.From.ID] {
			return nil
		}
		uidStr, course, _ := strings.Cut(arg, ":")
		uid, err := strconv.ParseInt(uidStr, 10, 64)
		if err != nil {
			return err
		}
		if action == "ok" {
			return b.grant(ctx, chatID, uid, course)
		}
		if err := b.store.Reject(uid, course); err != nil {
			return err
		}
		ul := b.langOf(uid)
		_ = b.api.SendMessage(ctx, uid, b.tr.T(ul, "pay.rejected"),
			&tg.InlineKeyboard{Rows: [][]tg.InlineButton{row(link(b.tr.T(ul, "btn.write_liza"), b.cat.PersonalURL))}})
		return b.api.SendMessage(ctx, chatID, fmt.Sprintf("❌ Відхилено: %d / %s", uid, course), nil)
	}
	return nil
}

// onBuy creates an acquiring invoice and sends the payment link.
func (b *Bot) onBuy(ctx context.Context, chatID int64, from tg.User, courseID string) error {
	c, ok := b.cat.Course(courseID)
	if !ok || b.pay == nil || c.AmountUAH <= 0 || c.Waitlist {
		return nil
	}
	lang := b.lang(from)
	if b.store.HasAccess(from.ID, c.ID) {
		return b.sendAccess(ctx, from.ID, c)
	}
	o, err := b.store.NewOrder(from.ID, c.ID, int64(c.AmountUAH)*100, b.pay.Name())
	if err != nil {
		return err
	}
	inv, err := b.pay.CreateInvoice(ctx, payment.Order{
		ID: o.ID, UserID: from.ID, CourseID: c.ID, AmountKop: o.AmountKop,
		Description: "Онлайн-курс " + b.title(b.cat.DefaultLang, c),
	})
	if err != nil {
		log.Printf("create invoice %s: %v", o.ID, err)
		_, _, _ = b.store.SetOrderStatus(o.ID, string(payment.StatusFailed))
		return b.api.SendMessage(ctx, chatID, b.tr.T(lang, "pay.error"), &tg.InlineKeyboard{Rows: [][]tg.InlineButton{
			row(link(b.tr.T(lang, "btn.write_liza"), b.cat.PersonalURL)), b.back(lang)}})
	}
	if err := b.store.SetOrderRef(o.ID, inv.Ref); err != nil {
		return err
	}
	price := b.priceLabel(lang, c)
	return b.api.SendMessage(ctx, chatID,
		b.tr.T(lang, "pay.invoice", html.EscapeString(price), html.EscapeString(b.title(lang, c))),
		&tg.InlineKeyboard{Rows: [][]tg.InlineButton{row(link(b.tr.T(lang, "btn.pay_now", price), inv.URL)), b.back(lang)}})
}

// OnPayment handles a verified acquiring webhook. Safe to call repeatedly
// for the same event: access is granted once.
func (b *Bot) OnPayment(ctx context.Context, ev payment.Event) error {
	o, ok := b.store.Order(ev.OrderID)
	if !ok {
		return fmt.Errorf("payment for unknown order %q", ev.OrderID)
	}
	c, ok := b.cat.Course(o.CourseID)
	if !ok {
		return fmt.Errorf("order %s: unknown course %q", o.ID, o.CourseID)
	}
	if ev.Status == payment.StatusPaid && ev.AmountKop != o.AmountKop {
		_ = b.notifyAdmins(ctx, fmt.Sprintf("⚠️ Оплата з іншою сумою: замовлення <code>%s</code>, очікували %d, прийшло %d коп. Доступ не видано, перевір вручну.",
			o.ID, o.AmountKop, ev.AmountKop), nil)
		return fmt.Errorf("order %s: amount %d != %d", o.ID, ev.AmountKop, o.AmountKop)
	}
	o, changed, err := b.store.SetOrderStatus(o.ID, string(ev.Status))
	if err != nil || !changed {
		return err
	}
	lang := b.langOf(o.UserID)
	switch ev.Status {
	case payment.StatusPaid:
		if err := b.store.Grant(o.UserID, c.ID); err != nil {
			return err
		}
		sendErr := b.sendAccess(ctx, o.UserID, c)
		cust, _ := b.store.Customer(o.UserID)
		who := html.EscapeString(cust.Name)
		if cust.Username != "" {
			who += " @" + cust.Username
		}
		note := fmt.Sprintf("💰 <b>Оплата</b> %s\nКурс: %s\nКлієнт: %s (<code>%d</code>)\nЗамовлення: <code>%s</code>",
			b.tr.T("uk", "money", o.AmountKop/100), html.EscapeString(b.title("uk", c)), who, o.UserID, o.ID)
		if sendErr != nil {
			note += fmt.Sprintf("\n⚠️ Посилання не надіслано: %v", sendErr)
		}
		return b.notifyAdmins(ctx, note, nil)
	case payment.StatusFailed:
		return b.api.SendMessage(ctx, o.UserID, b.tr.T(lang, "pay.failed"), &tg.InlineKeyboard{Rows: [][]tg.InlineButton{
			row(btn(b.tr.T(lang, "btn.retry"), "buy:"+c.ID)), row(link(b.tr.T(lang, "btn.write_liza"), b.cat.PersonalURL))}})
	case payment.StatusRefunded:
		return b.notifyAdmins(ctx, fmt.Sprintf("↩️ Повернення коштів: %s, клієнт <code>%d</code>. Доступ автоматично не знято: /revoke %d %s",
			html.EscapeString(b.title("uk", c)), o.UserID, o.UserID, c.ID), nil)
	}
	return nil
}

func (b *Bot) onPaidClaim(ctx context.Context, chatID int64, from tg.User, courseID string) error {
	c, ok := b.cat.Course(courseID)
	if !ok || c.Waitlist {
		return nil
	}
	if b.store.HasAccess(from.ID, c.ID) {
		return b.sendAccess(ctx, from.ID, c)
	}
	if err := b.store.Claim(from.ID, displayName(from), from.Username, c.ID); err != nil {
		return err
	}
	if err := b.api.SendMessage(ctx, chatID, b.txt(b.lang(from), b.cat.PaidThanks), nil); err != nil {
		return err
	}
	who := html.EscapeString(displayName(from))
	if from.Username != "" {
		who += " @" + from.Username
	}
	note := fmt.Sprintf("💰 <b>Нова оплата на перевірку</b>\nКурс: %s\nКлієнт: %s\nID: <code>%d</code>",
		html.EscapeString(b.title("uk", c)), who, from.ID)
	kb := &tg.InlineKeyboard{Rows: [][]tg.InlineButton{{
		btn("✅ Видати доступ", fmt.Sprintf("ok:%d:%s", from.ID, c.ID)),
		btn("❌ Відхилити", fmt.Sprintf("no:%d:%s", from.ID, c.ID)),
	}}}
	return b.notifyAdmins(ctx, note, kb)
}

func (b *Bot) grant(ctx context.Context, adminChat, uid int64, courseID string) error {
	c, ok := b.cat.Course(courseID)
	if !ok || c.ChannelID == 0 {
		return b.api.SendMessage(ctx, adminChat, "Невідомий курс або курс без каналу: "+html.EscapeString(courseID), nil)
	}
	if err := b.store.Grant(uid, c.ID); err != nil {
		return err
	}
	if err := b.sendAccess(ctx, uid, c); err != nil {
		return b.api.SendMessage(ctx, adminChat, fmt.Sprintf("⚠️ Доступ збережено, але посилання не надіслано (%d): %v", uid, err), nil)
	}
	return b.api.SendMessage(ctx, adminChat, fmt.Sprintf("✅ Доступ видано: %d / %s", uid, html.EscapeString(b.title("uk", c))), nil)
}

func (b *Bot) sendAccess(ctx context.Context, uid int64, c catalog.Course) error {
	inv, err := b.api.CreatePersonalInvite(ctx, c.ChannelID, fmt.Sprintf("u%d-%s", uid, c.ID), b.ttl)
	if err != nil {
		return err
	}
	lang := b.langOf(uid)
	return b.api.SendMessage(ctx, uid, b.txt(lang, b.cat.AccessGranted), &tg.InlineKeyboard{Rows: [][]tg.InlineButton{
		row(link(b.tr.T(lang, "btn.open_course", b.title(lang, c)), inv))}})
}

// onJoinRequest auto-approves paid users when the channel uses a
// "request to join" link; everyone else gets the course offer in private.
func (b *Bot) onJoinRequest(ctx context.Context, r *tg.ChatJoinRequest) error {
	c, ok := b.cat.CourseByChannel(r.Chat.ID)
	if !ok {
		return nil
	}
	if b.store.HasAccess(r.From.ID, c.ID) {
		return b.api.ApproveJoinRequest(ctx, r.Chat.ID, r.From.ID)
	}
	lang := b.lang(r.From)
	t, kb := b.courseCard(lang, c, r.From.ID)
	return b.api.SendMessage(ctx, r.UserChatID, b.tr.T(lang, "card.closed_channel")+"\n\n"+t, kb)
}

func (b *Bot) joinWaitlist(ctx context.Context, chatID int64, from tg.User, c catalog.Course) error {
	already, err := b.store.JoinWaitlist(from.ID, displayName(from), from.Username, c.ID)
	if err != nil {
		return err
	}
	lang := b.lang(from)
	kb := &tg.InlineKeyboard{}
	if b.cat.FreeChannelURL != "" {
		kb.Rows = append(kb.Rows, row(link(b.tr.T(lang, "btn.free_channel"), b.cat.FreeChannelURL)))
	}
	kb.Rows = append(kb.Rows, b.back(lang))
	if err := b.api.SendMessage(ctx, chatID, b.txt(lang, b.cat.Waitlist), kb); err != nil {
		return err
	}
	if !already {
		return b.notifyAdmins(ctx, fmt.Sprintf("⭐ Лист очікування «%s»: %s (<code>%d</code>)",
			html.EscapeString(b.title("uk", c)), html.EscapeString(displayName(from)), from.ID), nil)
	}
	return nil
}

func (b *Bot) notifyAdmins(ctx context.Context, text string, kb *tg.InlineKeyboard) error {
	var firstErr error
	for id := range b.admins {
		if err := b.api.SendMessage(ctx, id, text, kb); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}

const adminHelp = `<b>Команди адміна</b>
/grant &lt;user_id&gt; &lt;course&gt; — видати доступ і надіслати посилання
/revoke &lt;user_id&gt; &lt;course&gt; — забрати доступ і видалити з каналу
/stats — статистика
Курси: `

func (b *Bot) adminCommand(ctx context.Context, chatID int64, cmd, arg string) (bool, error) {
	switch cmd {
	case "/help", "/admin":
		ids := make([]string, 0, len(b.cat.Courses))
		for _, c := range b.cat.Courses {
			ids = append(ids, c.ID)
		}
		return true, b.api.SendMessage(ctx, chatID, adminHelp+strings.Join(ids, ", "), nil)
	case "/grant", "/revoke":
		f := strings.Fields(arg)
		if len(f) != 2 {
			return true, b.api.SendMessage(ctx, chatID, "Формат: "+cmd+" &lt;user_id&gt; &lt;course&gt;", nil)
		}
		uid, err := strconv.ParseInt(f[0], 10, 64)
		if err != nil {
			return true, b.api.SendMessage(ctx, chatID, "user_id має бути числом", nil)
		}
		if cmd == "/grant" {
			return true, b.grant(ctx, chatID, uid, f[1])
		}
		c, ok := b.cat.Course(f[1])
		if !ok {
			return true, b.api.SendMessage(ctx, chatID, "Невідомий курс", nil)
		}
		if err := b.store.Revoke(uid, c.ID); err != nil {
			return true, err
		}
		if err := b.api.RemoveMember(ctx, c.ChannelID, uid); err != nil {
			return true, b.api.SendMessage(ctx, chatID, fmt.Sprintf("Доступ знято, але з каналу не видалено: %v", err), nil)
		}
		return true, b.api.SendMessage(ctx, chatID, fmt.Sprintf("🚫 Доступ забрано: %d / %s", uid, c.ID), nil)
	case "/stats":
		st := b.store.Stats()
		var sb strings.Builder
		fmt.Fprintf(&sb, "📊 <b>Статистика</b>\nКористувачів бота: %d\nАвтоматичних оплат: %d\n", st.Users, st.Paid)
		for _, c := range b.cat.Courses {
			t := html.EscapeString(b.title("uk", c))
			if c.Waitlist {
				fmt.Fprintf(&sb, "%s — лист очікування: %d\n", t, st.Waitlist[c.ID])
				continue
			}
			fmt.Fprintf(&sb, "%s — куплено: %d, чекають перевірки: %d\n", t, st.Granted[c.ID], st.Pending[c.ID])
		}
		return true, b.api.SendMessage(ctx, chatID, sb.String(), nil)
	}
	return false, nil
}
