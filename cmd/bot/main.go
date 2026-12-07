// Command bot runs Liza's Telegram bot.
//
// Environment:
//
//	BOT_TOKEN          Telegram bot token (required; never commit it)
//	ADMIN_IDS          comma-separated Telegram user ids of admins (required)
//	CATALOG_PATH       default config/catalog.json
//	DATA_PATH          default data/customers.json
//
//	HTTP_ADDR          e.g. ":8080"; starts the HTTP server (payment webhooks,
//	                   Telegram webhook, health check). Empty = no server.
//	PUBLIC_URL         public https base of that server, e.g. https://bot.coachliz.fitness
//	TG_WEBHOOK_SECRET  if set (with PUBLIC_URL), Telegram delivers updates to
//	                   PUBLIC_URL/tg/webhook instead of long polling
//
//	PAYMENT_PROVIDER   "" (manual: admin confirms), "sandbox" (local test) or "monobank"
//	MONO_TOKEN         monobank acquiring X-Token (for PAYMENT_PROVIDER=monobank)
//	BOT_USERNAME       default coach_liz_bot (customer returns here after paying)
package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/alexapps/liza-fit/internal/bot"
	"github.com/alexapps/liza-fit/internal/catalog"
	"github.com/alexapps/liza-fit/internal/i18n"
	"github.com/alexapps/liza-fit/internal/payment"
	"github.com/alexapps/liza-fit/internal/store"
	tg "github.com/alexapps/liza-fit/internal/telegram"
)

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func randomSecret() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func main() {
	token := os.Getenv("BOT_TOKEN")
	if token == "" {
		log.Fatal("BOT_TOKEN is required")
	}
	var admins []int64
	for _, s := range strings.Split(os.Getenv("ADMIN_IDS"), ",") {
		if s = strings.TrimSpace(s); s == "" {
			continue
		}
		id, err := strconv.ParseInt(s, 10, 64)
		if err != nil {
			log.Fatalf("ADMIN_IDS: %v", err)
		}
		admins = append(admins, id)
	}
	if len(admins) == 0 {
		log.Fatal("ADMIN_IDS is required (comma-separated Telegram user ids)")
	}

	cat, err := catalog.Load(env("CATALOG_PATH", "config/catalog.json"))
	if err != nil {
		log.Fatal(err)
	}
	tr, err := i18n.Load(cat.DefaultLang)
	if err != nil {
		log.Fatal(err)
	}
	st, err := store.Open(env("DATA_PATH", "data/customers.json"))
	if err != nil {
		log.Fatal(err)
	}

	addr := os.Getenv("HTTP_ADDR")
	publicURL := strings.TrimRight(os.Getenv("PUBLIC_URL"), "/")
	botURL := "https://t.me/" + env("BOT_USERNAME", "coach_liz_bot")

	api := tg.New(token)
	b := bot.New(api, cat, st, tr, admins)

	var pay payment.Provider
	var sandbox *payment.Sandbox
	switch p := os.Getenv("PAYMENT_PROVIDER"); p {
	case "":
	case "sandbox":
		base := publicURL
		if base == "" {
			base = "http://localhost" + addr
		}
		sandbox = &payment.Sandbox{BaseURL: base, Secret: randomSecret()}
		pay = sandbox
	case "monobank":
		if os.Getenv("MONO_TOKEN") == "" || publicURL == "" {
			log.Fatal("monobank needs MONO_TOKEN and PUBLIC_URL")
		}
		pay = &payment.Monobank{Token: os.Getenv("MONO_TOKEN"),
			WebhookURL: publicURL + "/pay/monobank/webhook", RedirectURL: botURL}
	default:
		log.Fatalf("unknown PAYMENT_PROVIDER %q", p)
	}
	if pay != nil {
		if addr == "" {
			log.Fatal("PAYMENT_PROVIDER needs HTTP_ADDR to receive webhooks")
		}
		b.WithPayments(pay)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// Localized "/" menu: default + one per language.
	for _, l := range tr.Langs() {
		code := l
		if l == tr.Default() {
			code = ""
		}
		if err := api.SetCommands(ctx, b.Commands(l), code); err != nil {
			log.Printf("setMyCommands %s: %v", l, err)
		}
	}

	webhookSecret := os.Getenv("TG_WEBHOOK_SECRET")
	useWebhook := webhookSecret != "" && publicURL != "" && addr != ""

	if addr != "" {
		srv := &http.Server{Addr: addr, Handler: routes(b, pay, sandbox, webhookSecret, botURL), ReadHeaderTimeout: 10 * time.Second}
		go func() {
			log.Printf("http on %s", addr)
			if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
				log.Fatal(err)
			}
		}()
		defer func() {
			sctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			_ = srv.Shutdown(sctx)
		}()
	}

	payName := "manual"
	if pay != nil {
		payName = pay.Name()
	}
	log.Printf("bot started: %d courses, %d admins, langs %v, payments: %s", len(cat.Courses), len(admins), tr.Langs(), payName)

	if useWebhook {
		if err := api.SetWebhook(ctx, publicURL+"/tg/webhook", webhookSecret); err != nil {
			log.Fatal(err)
		}
		log.Print("telegram: webhook mode")
		<-ctx.Done()
		log.Print("bot stopped")
		return
	}

	if err := api.DeleteWebhook(ctx); err != nil {
		log.Printf("deleteWebhook: %v", err)
	}
	log.Print("telegram: long polling")
	offset := 0
	for ctx.Err() == nil {
		ups, err := api.GetUpdates(ctx, offset)
		if err != nil {
			if ctx.Err() != nil {
				break
			}
			log.Printf("getUpdates: %v", err)
			time.Sleep(3 * time.Second)
			continue
		}
		for _, u := range ups {
			offset = u.UpdateID + 1
			b.Handle(ctx, u)
		}
	}
	log.Print("bot stopped")
}

func routes(b *bot.Bot, pay payment.Provider, sandbox *payment.Sandbox, tgSecret, botURL string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("ok")) })

	if tgSecret != "" {
		mux.HandleFunc("POST /tg/webhook", func(w http.ResponseWriter, r *http.Request) {
			if subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Telegram-Bot-Api-Secret-Token")), []byte(tgSecret)) != 1 {
				http.Error(w, "forbidden", http.StatusForbidden)
				return
			}
			var u tg.Update
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&u); err != nil {
				http.Error(w, "bad update", http.StatusBadRequest)
				return
			}
			b.Handle(r.Context(), u)
		})
	}

	if pay != nil {
		mux.HandleFunc("POST /pay/"+pay.Name()+"/webhook", func(w http.ResponseWriter, r *http.Request) {
			ev, err := pay.ParseWebhook(r)
			if err != nil {
				log.Printf("payment webhook: %v", err)
				http.Error(w, "bad webhook", http.StatusUnauthorized)
				return
			}
			if err := b.OnPayment(r.Context(), ev); err != nil {
				log.Printf("payment %s: %v", ev.OrderID, err)
				http.Error(w, "error", http.StatusInternalServerError)
				return
			}
			if sandbox != nil { // browser form: show a page, not an empty 200
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
				_, _ = w.Write([]byte(`<meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;text-align:center;margin-top:60px"><h2>Готово: ` +
					string(ev.Status) + `</h2><a href="` + botURL + `">Повернутись у Telegram</a></body>`))
			}
		})
	}
	if sandbox != nil {
		mux.HandleFunc("GET /pay/sandbox/checkout", sandbox.CheckoutPage)
	}
	return mux
}
