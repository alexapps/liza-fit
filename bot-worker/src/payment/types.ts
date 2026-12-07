// Acquiring integration point.
//
// Flow: the bot creates an order, the provider returns a payment page
// (createInvoice), later the provider calls our webhook; parseWebhook verifies
// it and returns an event, and the bot grants access when the order is paid.

import type { OrderStatus } from "../store.ts";

export interface PaymentOrder {
	id: string; // our order id, sent as reference
	userId: number;
	courseId: string;
	amountKop: number; // 990 грн = 99000
	description: string;
}

export interface Invoice {
	url: string; // payment page for the customer
	ref: string; // provider invoice id
}

export interface PaymentEvent {
	orderId: string;
	ref: string;
	status: OrderStatus;
	amountKop: number;
}

export interface PaymentProvider {
	name: string;
	createInvoice(o: PaymentOrder): Promise<Invoice>;
	/** Must verify authenticity; throws BadSignature otherwise. */
	parseWebhook(req: Request): Promise<PaymentEvent>;
}

export class BadSignature extends Error {
	constructor() {
		super("bad webhook signature");
	}
}
