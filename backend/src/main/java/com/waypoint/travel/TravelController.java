package com.waypoint.travel;

import java.security.Principal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import static org.springframework.http.HttpStatus.*;

@RestController
@SecurityRequirement(name = "session")
@RequestMapping("/api/travel")
class TravelController {
    private final TravelService travel;

    TravelController(TravelService travel) {
        this.travel = travel;
    }

    record Profile(@NotBlank @Size(max = 80) String name,
                   @NotBlank @Email @Size(max = 254) String email,
                   @NotNull @Pattern(regexp = "\\+?[\\d ()-]{7,22}") String phone,
                   @NotNull @Size(max = 12) List<@NotBlank @Size(max = 80) String> travellers) {}

    record Trip(String id, String productId, String kind, String name, String from, String city, int people,
                String traveller, String time, String date, String end, int amount, String status, String refund, String payment) {}
    record Account(Profile profile, List<Trip> trips, List<Trip> adminTrips) {}
    record Reservation(String id) {}

    @GetMapping
    Account account(Principal principal) {
        return travel.account(principal.getName());
    }

    @GetMapping(value = "/receipts/{id}", produces = MediaType.TEXT_PLAIN_VALUE)
    ResponseEntity<String> receipt(Principal principal, @PathVariable String id) {
        if (!id.matches("BK[0-9]{4,12}")) throw new ResponseStatusException(BAD_REQUEST);
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + id + ".txt\"")
            .body(travel.receipt(principal.getName(), id));
    }

    @PutMapping("/profile")
    Map<String, Boolean> profile(Principal principal, @Valid @RequestBody Profile profile,
                                 @RequestHeader("X-Request-ID") UUID correlation) {
        travel.saveProfile(principal.getName(), profile, correlation);
        return Map.of("ok", true);
    }

    @PostMapping("/bookings")
    Reservation book(Principal principal, @Valid @RequestBody Checkout input,
                           @RequestHeader("X-Request-ID") UUID correlation) {
        String customer = principal.getName();
        if (travel.throttled(customer)) throw new ResponseStatusException(TOO_MANY_REQUESTS);
        return new Reservation(travel.book(customer, input, correlation));
    }

    @ExceptionHandler({MethodArgumentNotValidException.class, HttpMessageNotReadableException.class})
    ResponseEntity<?> invalid() {
        return ResponseEntity.badRequest().body(Map.of("error", "Check your details and try again."));
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> rejected(ResponseStatusException ex) {
        if (ex.getStatusCode() == TOO_MANY_REQUESTS) {
            return ResponseEntity.status(TOO_MANY_REQUESTS).header(HttpHeaders.RETRY_AFTER, "60")
                .body(Map.of("error", "Too many requests. Retry in one minute."));
        }
        return ResponseEntity.status(ex.getStatusCode()).body(Map.of("error", switch (ex.getStatusCode().value()) {
            case 404 -> "Receipt not found.";
            case 409 -> "This checkout was already used. Review the booking and try again.";
            default -> "Check your route, travel dates and guest count.";
        }));
    }

    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<?> unavailable() {
        return ResponseEntity.status(SERVICE_UNAVAILABLE).body(Map.of("error", "Service unavailable. Please retry."));
    }
}
