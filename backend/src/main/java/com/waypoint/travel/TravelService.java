package com.waypoint.travel;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

import com.waypoint.travel.TravelController.Account;
import com.waypoint.travel.TravelController.Trip;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.springframework.http.HttpStatus.*;

@Service
class TravelService {
    private final JdbcClient db;
    private final ObjectMapper json;

    TravelService(JdbcClient db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    @Transactional(readOnly = true)
    Account account(String customer) {
        var profile = db.sql("""
            SELECT coalesce(p.name,u.name), coalesce(p.email,u.email), coalesce(p.phone,''),
                   ARRAY(SELECT name FROM travellers WHERE customer=u.id ORDER BY position)
            FROM "user" u LEFT JOIN profiles p ON p.id=u.id WHERE u.id=?
            """).param(customer).query((rs, _) -> new TravelController.Profile(rs.getString(1), rs.getString(2),
                rs.getString(3), List.of((String[]) rs.getArray(4).getArray()))).single();
        var trips = db.sql("""
            SELECT id, details FROM booking_records WHERE customer=? ORDER BY seq DESC
            """).param(customer).query((rs, _) -> {
                var id = rs.getString(1);
                var details = json.readTree(rs.getString(2));
                var booking = details.path("booking");
                var payment = details.path("payment");
                String status = booking.path("status").asString();
                String refund = details.path("refund").path("state").asString();
                var meta = details.has("meta") ? details.get("meta") : legacy(id);
                return new Trip(id, meta.path("productId").asString(), meta.path("kind").asString(),
                    meta.path("name").asString(), meta.path("from").asString(), meta.path("city").asString(),
                    meta.path("people").asInt(), meta.path("traveller").asString(), meta.path("time").asString(),
                    booking.path("start").asString(), booking.path("end").asString(), payment.path("amount").asInt(),
                    status, refund, status.equals("cancelled") && refund.equals("processed") ? "refunded" : payment.path("status").asString());
            }).list();
        return new Account(profile, trips, List.of());
    }

    // Older imported simulator reservations predate the meta field.
    private JsonNode legacy(String id) {
        boolean cab = id.equals("BK1003");
        return json.createObjectNode().put("productId", "").put("kind", cab ? "cab" : "flight")
            .put("name", cab ? "Airport pickup" : "Skyline · SK 482").put("from", "Delhi").put("city", "Jaipur")
            .put("people", 1).put("traveller", id.equals("BK9001") ? "Kavi Raj" : "Aarav Sharma")
            .put("time", cab ? "12:00" : "09:30");
    }

    String receipt(String customer, String id) {
        return db.sql("""
            SELECT p.amount,p.currency,p.status FROM payments p JOIN bookings b ON b.id=p.booking
            WHERE b.customer=? AND b.id=?
            """).params(customer, id).query((rs, _) -> "WayPoint simulated receipt\n" + id + "\n"
                + rs.getString(2) + " " + rs.getInt(1) + "\n" + rs.getString(3) + "\n")
            .optional().orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
    }

    @Transactional
    void saveProfile(String customer, TravelController.Profile profile, UUID correlation) {
        db.sql("""
            INSERT INTO profiles VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE
            SET name=excluded.name,email=excluded.email,phone=excluded.phone
            """).params(customer, profile.name(), profile.email(), profile.phone()).update();
        db.sql("DELETE FROM travellers WHERE customer=?").param(customer).update();
        for (int i = 0; i < profile.travellers().size(); i++) {
            db.sql("INSERT INTO travellers VALUES(?,?,?)").params(customer, i + 1, profile.travellers().get(i)).update();
        }
        audit(customer, "profile", customer, correlation);
    }

    boolean throttled(String customer) {
        return db.sql("""
            INSERT INTO rate_limits AS r VALUES(encode(sha256(convert_to(?, 'UTF8')), 'hex'),now()+interval '1 minute',1)
            ON CONFLICT(key) DO UPDATE SET
              hits=CASE WHEN r.until_time<=now() THEN 1 ELSE r.hits+1 END,
              until_time=CASE WHEN r.until_time<=now() THEN excluded.until_time ELSE r.until_time END
            RETURNING hits > 15
            """).param("book:" + customer).query(Boolean.class).single();
    }

    @Transactional
    String book(String customer, Checkout input, UUID correlation) {
        // Share the same customer lock as the Phase E handler during cutover and rollback.
        db.sql("SELECT id FROM \"user\" WHERE id=? FOR UPDATE").param(customer).query(String.class).single();
        String key = input.requestId().toString();
        byte[] normalized = json.writeValueAsBytes(input);
        var prior = db.sql("""
            SELECT c.booking, i.fingerprint IS NULL OR i.fingerprint=sha256(?) AS matches
            FROM checkouts c LEFT JOIN waypoint.checkout_inputs i USING(customer,request)
            WHERE c.customer=? AND c.request=?
            """).params(normalized, customer, key).query((rs, _) -> {
                if (!rs.getBoolean("matches")) throw new ResponseStatusException(CONFLICT);
                return rs.getString("booking");
            }).optional();
        if (prior.isPresent()) return prior.get();

        var item = db.sql("""
            SELECT details->>'kind' AS kind, details->>'name' AS name, details->>'city' AS city,
                   details->>'time' AS time, (details->>'price')::int AS price
            FROM inventory WHERE id=? FOR SHARE
            """).param(input.productId()).query(Checkout.Product.class).optional()
            .orElseThrow(() -> new ResponseStatusException(BAD_REQUEST));
        var cities = db.sql("SELECT DISTINCT details->>'city' FROM inventory WHERE details->>'kind'='hotel'")
            .query(String.class).set();
        var reservation = input.quote(item, cities, LocalDate.now(ZoneId.of("Asia/Kolkata")));
        var id = db.sql("INSERT INTO bookings(customer,product,details) VALUES(?,?,?) RETURNING id")
            .params(customer, input.productId(), json.writeValueAsString(reservation.details())).query(String.class).single();
        db.sql("INSERT INTO payments VALUES(?,?,'INR','charged',0)").params(id, reservation.amount()).update();
        db.sql("INSERT INTO refunds(booking,state) VALUES(?,'no refund recorded')").param(id).update();
        db.sql("INSERT INTO checkouts VALUES(?,?,?)").params(customer, key, id).update();
        db.sql("INSERT INTO waypoint.checkout_inputs VALUES(?,?,sha256(?))").params(customer, key, normalized).update();
        audit(customer, "book", id, correlation);
        return id;
    }

    private void audit(String actor, String action, String target, UUID correlation) {
        db.sql("INSERT INTO audit(actor,action,target,correlation,outcome) VALUES(?,?,?,?,'ok')")
            .params(actor, action, target, correlation).update();
    }
}
