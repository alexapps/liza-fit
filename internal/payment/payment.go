// Package payment is the acquiring integration point.
//
// Flow: the bot creates an Order, asks the Provider for a payment page
// (CreateInvoice) and sends the link to the customer. The provider later calls
// our webhook; ParseWebhook verifies it and returns an Event, and the bot
// grants access when the order is Paid.
//
// Implementations: monobank (real acquiring) and sandbox (local testing,
// no money involved). WayForPay / LiqPay can be added by implementing Provider.
package payment

import (
	"context"
	"errors"
	"net/http"
)

type Order struct {
	ID          string // our order id, sent to the provider as reference
	UserID      int64  // Telegram user id
	CourseID    string
	AmountKop   int64  // amount in kopecks (990 грн = 99000)
	Description string // shown on the payment page
}

type Invoice struct {
	URL string // payment page for the customer
	Ref string // provider's invoice id
}

type Status string

const (
	StatusPending  Status = "pending"
	StatusPaid     Status = "paid"
	StatusFailed   Status = "failed"
	StatusRefunded Status = "refunded"
)

type Event struct {
	OrderID   string
	Ref       string
	Status    Status
	AmountKop int64
}

type Provider interface {
	Name() string
	CreateInvoice(ctx context.Context, o Order) (Invoice, error)
	// ParseWebhook must verify the request's authenticity before returning.
	ParseWebhook(r *http.Request) (Event, error)
}

var ErrBadSignature = errors.New("payment: bad webhook signature")
