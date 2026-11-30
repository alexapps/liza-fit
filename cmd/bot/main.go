package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/alexapps/liza-fit/internal/bot"
	"github.com/alexapps/liza-fit/internal/catalog"
	"github.com/alexapps/liza-fit/internal/store"
	tg "github.com/alexapps/liza-fit/internal/telegram"
)

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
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
	st, err := store.Open(env("DATA_PATH", "data/customers.json"))
	if err != nil {
		log.Fatal(err)
	}

	api := tg.New(token)
	b := bot.New(api, cat, st, admins)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	log.Printf("bot started, %d courses, %d admins", len(cat.Courses), len(admins))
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
