-- Phase E owns public.checkouts. Keep the Java migration history and extra data separate.
CREATE TABLE waypoint.checkout_inputs (
    customer text NOT NULL,
    request text NOT NULL,
    fingerprint bytea NOT NULL,
    PRIMARY KEY (customer, request),
    FOREIGN KEY (customer, request) REFERENCES public.checkouts(customer, request) ON DELETE CASCADE
);
