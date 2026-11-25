package main 

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
)

const maxAttempts = 5 

var signingSecret = "whsec_demo_secret" 

// ─────────────────────────────────────────────────────────────
// 2. NAMED TYPES (like branded types in TS)
// ─────────────────────────────────────────────────────────────

// Cents is a distinct type: you can't pass a plain int64 by accident.
// TS: type Cents = number & { __brand: "Cents" }
type Cents int64

type MerchantID string
type PaymentID string

// ─────────────────────────────────────────────────────────────
// 3. ENUMS (Go uses constants + iota)
// ─────────────────────────────────────────────────────────────

// TS: type PaymentStatus = "pending" | "succeeded" | "failed"
type PaymentStatus int

const (
	StatusPending   PaymentStatus = iota // 0
	StatusSucceeded                      // 1
	StatusFailed                         // 2
)

func (s PaymentStatus) String() string {
	switch s { // no "break" needed: Go cases never fall through
	case StatusPending:
		return "pending"
	case StatusSucceeded:
		return "succeeded"
	case StatusFailed:
		return "failed"
	default:
		return "unknown"
	}
}

// ─────────────────────────────────────────────────────────────
// 4. STRUCTS (like TS interfaces/objects, but concrete)
// ─────────────────────────────────────────────────────────────

// Capitalized names are PUBLIC (exported); lowercase names are private.
// The `json:"..."` tags control JSON field names.
// TS: interface Payment { id: string; merchantId: string; amount: number; ... }
type Payment struct {
	ID         PaymentID     `json:"id"`
	MerchantID MerchantID    `json:"merchant_id"`
	Amount     Cents         `json:"amount"`
	Currency   string        `json:"currency"`
	Status     PaymentStatus `json:"-"` // "-" = never put in JSON
	CreatedAt  time.Time     `json:"created_at"`
}

// Method on Cents: format 15000 → "150.00 MAD"
func (c Cents) Format() string {
	return fmt.Sprintf("%d.%02d MAD", c/100, c%100)
}

type WebhookDelivery struct {
	ID       int
	URL      string
	Event    string
	Payload  Payment
	Attempts int
}

// ─────────────────────────────────────────────────────────────
// 5. INTERFACES (implemented implicitly, no "implements" keyword)
// ─────────────────────────────────────────────────────────────

// Anything with a Send method of this shape IS a Sender.
// TS: interface Sender { send(ctx, url, body, sig): Promise<number> }
type Sender interface {
	Send(ctx context.Context, url string, body []byte, signature string) (int, error)
}

// fakeSender pretends to call merchants' servers (no real network here).
type fakeSender struct{}

func (fakeSender) Send(ctx context.Context, url string, body []byte, sig string) (int, error) {
	select {
	case <-time.After(50 * time.Millisecond): // simulate network time
	case <-ctx.Done(): // the context was cancelled or timed out
		return 0, ctx.Err()
	}
	if strings.Contains(url, "down") {
		return 503, nil
	}
	return 200, nil
}

// ─────────────────────────────────────────────────────────────
// 6. ERRORS (returned as values, no try/catch)
// ─────────────────────────────────────────────────────────────

// A sentinel error you can compare against with errors.Is.
var ErrGiveUp = errors.New("max attempts reached")

// MULTIPLE RETURN VALUES: (result, error) is the standard Go pattern.
// TS: function sign(body: Uint8Array): string  (and throws on failure)
func sign(body []byte, timestamp int64) (string, error) {
	if len(body) == 0 {
		return "", errors.New("empty body") // return zero value + error
	}
	mac := hmac.New(sha256.New, []byte(signingSecret))
	// fmt.Fprintf writes into anything that accepts bytes, including the HMAC
	fmt.Fprintf(mac, "%d.%s", timestamp, body)
	return fmt.Sprintf("t=%d,v1=%s", timestamp, hex.EncodeToString(mac.Sum(nil))), nil
}

// ─────────────────────────────────────────────────────────────
// 7. POINTERS (pass *T to let a function modify the original)
// ─────────────────────────────────────────────────────────────

// d *WebhookDelivery = pointer, so d.Attempts++ changes the caller's value.
// (In TS, objects are always passed by reference; in Go you choose.)
func deliver(ctx context.Context, s Sender, d *WebhookDelivery) error {
	body, err := json.Marshal(d.Payload) // := declares AND assigns (type inferred)
	if err != nil {
		// %w wraps the error so callers can still inspect the original
		return fmt.Errorf("marshal delivery %d: %w", d.ID, err)
	}

	for d.Attempts < maxAttempts { // Go has only "for" (no while)
		d.Attempts++

		sig, err := sign(body, time.Now().Unix())
		if err != nil {
			return err
		}

		status, err := s.Send(ctx, d.URL, body, sig)
		if err == nil && status >= 200 && status < 300 {
			return nil // success
		}

		// exponential backoff: 10ms, 20ms, 40ms... (real worker: seconds/minutes)
		backoff := time.Duration(1<<d.Attempts) * 5 * time.Millisecond
		time.Sleep(backoff)
	}
	return fmt.Errorf("delivery %d to %s: %w", d.ID, d.URL, ErrGiveUp)
}

// ─────────────────────────────────────────────────────────────
// 8. GENERICS (Go 1.18+)
// ─────────────────────────────────────────────────────────────

// TS: function filter<T>(items: T[], keep: (x: T) => boolean): T[]
func Filter[T any](items []T, keep func(T) bool) []T {
	var out []T // nil slice, ready to append to
	for _, item := range items { // range gives (index, value); _ ignores index
		if keep(item) {
			out = append(out, item)
		}
	}
	return out
}

// ─────────────────────────────────────────────────────────────
// 9. RESULT TYPE for the concurrency demo
// ─────────────────────────────────────────────────────────────

type result struct {
	DeliveryID int
	Attempts   int
	Err        error
}

func main() {
	// ── Slices (dynamic arrays). TS: const payments: Payment[] = [...]
	payments := []Payment{
		{ID: "pay_1", MerchantID: "mer_atlas", Amount: 15000, Currency: "MAD", Status: StatusSucceeded, CreatedAt: time.Now()},
		{ID: "pay_2", MerchantID: "mer_souk", Amount: 4990, Currency: "MAD", Status: StatusFailed, CreatedAt: time.Now()},
		{ID: "pay_3", MerchantID: "mer_atlas", Amount: 120050, Currency: "MAD", Status: StatusSucceeded, CreatedAt: time.Now()},
	}

	// ── Generics + anonymous function (closure)
	succeeded := Filter(payments, func(p Payment) bool {
		return p.Status == StatusSucceeded
	})
	fmt.Println("Succeeded payments:", len(succeeded))

	// ── Maps. TS: const totals: Record<MerchantID, Cents> = {}
	totals := map[MerchantID]Cents{}
	for _, p := range succeeded {
		totals[p.MerchantID] += p.Amount // missing key starts at zero value (0)
	}
	for merchant, total := range totals {
		fmt.Printf("  %s → %s\n", merchant, total.Format())
	}

	// "comma ok" check: does the key exist?
	if _, ok := totals["mer_souk"]; !ok {
		fmt.Println("  mer_souk has no successful payments")
	}

	// ── Webhook deliveries to send
	deliveries := []*WebhookDelivery{
		{ID: 1, URL: "https://atlas.ma/hooks", Event: "payment.succeeded", Payload: payments[0]},
		{ID: 2, URL: "https://souk-down.ma/hooks", Event: "payment.failed", Payload: payments[1]},
		{ID: 3, URL: "https://atlas.ma/hooks", Event: "payment.succeeded", Payload: payments[2]},
	}

	// ── context with timeout: cancels everything after 2 seconds
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel() // defer = run this when main() returns (like finally)

	// ── GOROUTINES + CHANNELS: send all webhooks at the same time
	// TS equivalent: await Promise.all(deliveries.map(d => deliver(d)))
	results := make(chan result, len(deliveries)) // buffered channel
	var wg sync.WaitGroup
	var sender Sender = fakeSender{}

	for _, d := range deliveries {
		wg.Add(1)
		go func(d *WebhookDelivery) { // "go" starts a goroutine (a very cheap thread)
			defer wg.Done()
			err := deliver(ctx, sender, d)
			results <- result{DeliveryID: d.ID, Attempts: d.Attempts, Err: err} // send to channel
		}(d)
	}

	go func() {
		wg.Wait()
		close(results)
	}()

	fmt.Println("\nWebhook deliveries:")
	for r := range results { // receive until the channel is closed
		switch {
		case r.Err == nil:
			fmt.Printf("  #%d delivered after %d attempt(s)\n", r.DeliveryID, r.Attempts)
		case errors.Is(r.Err, ErrGiveUp):
			fmt.Printf("  #%d gave up: %v\n", r.DeliveryID, r.Err)
		default:
			fmt.Printf("  #%d error: %v\n", r.DeliveryID, r.Err)
		}
	}

	out, _ := json.MarshalIndent(payments[0], "", "  ")
	fmt.Println("\nPayment as JSON:")
	fmt.Println(string(out))
}