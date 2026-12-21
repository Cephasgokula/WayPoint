package com.waypoint.support;

import java.security.Principal;
import java.util.List;
import java.util.UUID;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api/support")
@SecurityRequirement(name = "session")
class SupportController {
    private final JdbcClient db;
    private final ObjectMapper json;

    SupportController(JdbcClient db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    record Chat(String id, String scenario, String owner) {}
    record Conversation(Chat chat, JsonNode messages, boolean pending, boolean error) {}
    record Queue(List<JsonNode> tickets) {}
    enum Fact { booking, payment, refund, flight, hotel, driver, itinerary }

    @GetMapping("/chats/{chat}")
    ResponseEntity<Conversation> conversation(Principal principal, @PathVariable UUID chat) {
        return ResponseEntity.of(db.sql("""
            SELECT c.scenario, c.owner,
              (SELECT outcome FROM runs WHERE chat=c.id ORDER BY id DESC LIMIT 1) AS outcome,
              COALESCE((SELECT json_agg(json_build_object('id',id,'role',role,'body',body,'time',time)
                ORDER BY id) FROM messages WHERE chat=c.id),'[]') AS messages
            FROM chats c WHERE c.id=? AND c.customer=?
            """).params(chat.toString(), principal.getName()).query((rs, _) ->
                new Conversation(new Chat(chat.toString(), rs.getString("scenario"), rs.getString("owner")),
                    json.readTree(rs.getString("messages")), "running".equals(rs.getString("outcome")),
                    "error".equals(rs.getString("outcome"))))
            .optional());
    }

    @GetMapping("/queue")
    Queue queue(Principal principal) {
        return new Queue(db.sql("""
            SELECT json_build_object('id',t.id,'chat',t.chat,'status',t.status,'priority',t.priority,
              'team',t.team,'issues',t.issues::json,'summary',t.summary::json,'reason',t.reason,'owner',c.owner,
              'messages',COALESCE((SELECT json_agg(json_build_object('id',id,'role',role,'body',body,'time',time)
                ORDER BY id) FROM messages WHERE chat=c.id),'[]'))
            FROM tickets t JOIN chats c ON c.id=t.chat JOIN staff s ON s.actor=?
            WHERE c.owner<>'BOT' AND (s.role='admin' OR s.team=t.team)
              AND (t.assignee IS NULL OR t.assignee=s.actor)
              AND t.rowid=(SELECT max(rowid) FROM tickets WHERE chat=t.chat)
            ORDER BY t.status='open' DESC,t.priority='emergency' DESC,t.priority='urgent' DESC,t.updated DESC
            """).param(principal.getName()).query((rs, _) -> json.readTree(rs.getString(1))).list());
    }

    // Restrict both the chat and the booking to the current traveller, even for staff.
    @GetMapping("/chats/{chat}/bookings/{booking}/{field}")
    ResponseEntity<JsonNode> fact(Principal principal, @PathVariable UUID chat, @PathVariable String booking, @PathVariable Fact field) {
        return ResponseEntity.of(db.sql("""
            SELECT b.details::jsonb -> ? AS fact
            FROM booking_records b JOIN chats c ON c.customer=b.customer
            WHERE b.customer=? AND b.id=? AND c.id=? AND c.owner='BOT'
            """).params(field.name(), principal.getName(), booking, chat.toString())
            .query((rs, _) -> {
                String value = rs.getString("fact");
                return value == null ? null : json.readTree(value);
            }).optional());
    }
}
