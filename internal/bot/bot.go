// Package bot implements Liza's sales/access bot.
//
// Payment itself happens outside Telegram (site / acquiring link): Telegram
// allows selling digital goods inside bots only for Stars. The bot shows the
// offer, collects "I paid" claims, lets an admin confirm them and then hands
// out a single-use invite link to the private channel with the videos.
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
	admins map[int64]bool
	ttl    time.Duration
}

func New(api API, cat *catalog.Catalog, st *store.Store, admins []int64) *Bot {
	m := map[int64]bool{}
	for _, a := range admins {
		m[a] = true
	}
	return &Bot{api: api, cat: cat, store: st, admins: m, ttl: 48 * time.Hour}
}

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

// ---------- keyboards ----------

func btn(text, data string) tg.InlineButton { return tg.InlineButton{Text: text, CallbackData: data} }
func link(text, url string) tg.InlineButton { return tg.InlineButton{Text: text, URL: url} }

func (b *Bot) mainMenu() *tg.InlineKeyboard {
	kb := &tg.InlineKeyboard{}
	for _, c := range b.cat.Courses {
		kb.Rows = append(kb.Rows, []tg.InlineButton{btn(c.Title, "c:"+c.ID)})
	}
	kb.Rows = append(kb.Rows,
		[]tg.InlineButton{btn("📍 Групові тренування", "groups")},
		[]tg.InlineButton{btn("💪 Персонально / онлайн 1:1", "personal")},
		[]tg.InlineButton{btn("⭐ Core Challenge — лист очікування", "wait")},
	)
	return kb
}

func back() []tg.InlineButton { return []tg.InlineButton{btn("⬅️ Меню", "menu")} }

func (b *Bot) courseCard(c catalog.Course, userID int64) (string, *tg.InlineKeyboard) {
	text := fmt.Sprintf("%s\n\n💳 Вартість: <b>%s</b>", c.Description, html.EscapeString(c.Price))
	kb := &tg.InlineKeyboard{}
	if b.store.HasAccess(userID, c.ID) {
		text += "\n\n✅ У тебе вже є доступ до цього курсу."
		kb.Rows = append(kb.Rows, []tg.InlineButton{btn("🔗 Надіслати посилання ще раз", "link:"+c.ID)})
	} else {
		kb.Rows = append(kb.Rows,
			[]tg.InlineButton{link("💳 Оплатити", c.PayURL)},
			[]tg.InlineButton{btn("✅ Я оплатила", "paid:"+c.ID)},
		)
	}
	kb.Rows = append(kb.Rows, back())
	return text, kb
}

// ---------- handlers ----------

func displayName(u tg.User) string {
	return strings.TrimSpace(u.FirstName + " " + u.LastName)
}

func (b *Bot) onMessage(ctx context.Context, m *tg.Message) error {
	from := *m.From
	text := strings.TrimSpace(m.Text)
	cmd, arg, _ := strings.Cut(text, " ")
	if err := b.store.Touch(from.ID, displayName(from), from.Username); err != nil {
		return err
	}

	if b.admins[from.ID] {
		if handled, err := b.adminCommand(ctx, m.Chat.ID, cmd, arg); handled {
			return err
		}
	}

	switch cmd {
	case "/start":
		// Deep link from the site / Instagram: t.me/<bot>?start=pilates
		if c, ok := b.cat.Course(strings.TrimSpace(arg)); ok {
			t, kb := b.courseCard(c, from.ID)
			return b.api.SendMessage(ctx, m.Chat.ID, t, kb)
		}
		if strings.TrimSpace(arg) == "core" {
			return b.joinWaitlist(ctx, m.Chat.ID, from)
		}
		return b.api.SendMessage(ctx, m.Chat.ID, b.cat.Welcome, b.mainMenu())
	default:
		return b.api.SendMessage(ctx, m.Chat.ID, b.cat.Welcome, b.mainMenu())
	}
}

func (b *Bot) onCallback(ctx context.Context, q *tg.CallbackQuery) error {
	if q.Message == nil {
		return b.api.AnswerCallback(ctx, q.ID, "")
	}
	chatID := q.Message.Chat.ID
	action, arg, _ := strings.Cut(q.Data, ":")
	_ = b.api.AnswerCallback(ctx, q.ID, "")

	switch action {
	case "menu":
		return b.api.SendMessage(ctx, chatID, b.cat.Welcome, b.mainMenu())
	case "c":
		c, ok := b.cat.Course(arg)
		if !ok {
			return nil
		}
		t, kb := b.courseCard(c, q.From.ID)
		return b.api.SendMessage(ctx, chatID, t, kb)
	case "groups":
		return b.api.SendMessage(ctx, chatID, b.cat.Groups, &tg.InlineKeyboard{Rows: [][]tg.InlineButton{
			{link("✍️ Написати Лізі", b.cat.PersonalURL)}, back()}})
	case "personal":
		return b.api.SendMessage(ctx, chatID, b.cat.Personal, &tg.InlineKeyboard{Rows: [][]tg.InlineButton{
			{link("✍️ Написати Лізі", b.cat.PersonalURL)}, back()}})
	case "wait":
		return b.joinWaitlist(ctx, chatID, q.From)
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
		_ = b.api.SendMessage(ctx, uid, "На жаль, не вдалося знайти твою оплату 🙁 Напиши Лізі, і ми розберемося.",
			&tg.InlineKeyboard{Rows: [][]tg.InlineButton{{link("✍️ Написати Лізі", b.cat.PersonalURL)}}})
		return b.api.SendMessage(ctx, chatID, fmt.Sprintf("❌ Відхилено: %d / %s", uid, course), nil)
	}
	return nil
}

func (b *Bot) onPaidClaim(ctx context.Context, chatID int64, from tg.User, courseID string) error {
	c, ok := b.cat.Course(courseID)
	if !ok {
		return nil
	}
	if b.store.HasAccess(from.ID, c.ID) {
		return b.sendAccess(ctx, from.ID, c)
	}
	if err := b.store.Claim(from.ID, displayName(from), from.Username, c.ID); err != nil {
		return err
	}
	if err := b.api.SendMessage(ctx, chatID, b.cat.PaidThanks, nil); err != nil {
		return err
	}
	who := html.EscapeString(displayName(from))
	if from.Username != "" {
		who += " @" + from.Username
	}
	note := fmt.Sprintf("💰 <b>Нова оплата на перевірку</b>\nКурс: %s\nКлієнт: %s\nID: <code>%d</code>",
		html.EscapeString(c.Title), who, from.ID)
	kb := &tg.InlineKeyboard{Rows: [][]tg.InlineButton{{
		btn("✅ Видати доступ", fmt.Sprintf("ok:%d:%s", from.ID, c.ID)),
		btn("❌ Відхилити", fmt.Sprintf("no:%d:%s", from.ID, c.ID)),
	}}}
	return b.notifyAdmins(ctx, note, kb)
}

func (b *Bot) grant(ctx context.Context, adminChat, uid int64, courseID string) error {
	c, ok := b.cat.Course(courseID)
	if !ok {
		return b.api.SendMessage(ctx, adminChat, "Невідомий курс: "+html.EscapeString(courseID), nil)
	}
	if err := b.store.Grant(uid, c.ID); err != nil {
		return err
	}
	if err := b.sendAccess(ctx, uid, c); err != nil {
		return b.api.SendMessage(ctx, adminChat, fmt.Sprintf("⚠️ Доступ збережено, але посилання не надіслано (%d): %v", uid, err), nil)
	}
	return b.api.SendMessage(ctx, adminChat, fmt.Sprintf("✅ Доступ видано: %d / %s", uid, c.Title), nil)
}

func (b *Bot) sendAccess(ctx context.Context, uid int64, c catalog.Course) error {
	inv, err := b.api.CreatePersonalInvite(ctx, c.ChannelID, fmt.Sprintf("u%d-%s", uid, c.ID), b.ttl)
	if err != nil {
		return err
	}
	return b.api.SendMessage(ctx, uid, b.cat.AccessGranted, &tg.InlineKeyboard{Rows: [][]tg.InlineButton{
		{link("🔓 Відкрити "+c.Title, inv)}}})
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
	t, kb := b.courseCard(c, r.From.ID)
	return b.api.SendMessage(ctx, r.UserChatID, "Це закритий канал курсу 🔒\n\n"+t, kb)
}

func (b *Bot) joinWaitlist(ctx context.Context, chatID int64, from tg.User) error {
	already, err := b.store.JoinWaitlist(from.ID, displayName(from), from.Username)
	if err != nil {
		return err
	}
	if err := b.api.SendMessage(ctx, chatID, b.cat.Waitlist, &tg.InlineKeyboard{Rows: [][]tg.InlineButton{back()}}); err != nil {
		return err
	}
	if !already {
		return b.notifyAdmins(ctx, fmt.Sprintf("⭐ Core Challenge, лист очікування: %s (<code>%d</code>)",
			html.EscapeString(displayName(from)), from.ID), nil)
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
		fmt.Fprintf(&sb, "📊 <b>Статистика</b>\nКористувачів бота: %d\n", st.Users)
		for _, c := range b.cat.Courses {
			fmt.Fprintf(&sb, "%s — куплено: %d, чекають перевірки: %d\n", html.EscapeString(c.Title), st.Granted[c.ID], st.Pending[c.ID])
		}
		fmt.Fprintf(&sb, "⭐ Лист очікування Core: %d", len(st.Waitlist))
		return true, b.api.SendMessage(ctx, chatID, sb.String(), nil)
	}
	return false, nil
}
