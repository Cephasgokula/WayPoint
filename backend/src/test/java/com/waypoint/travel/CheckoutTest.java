package com.waypoint.travel;

import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;

class CheckoutTest {
    private final LocalDate today = LocalDate.of(2030, 1, 1);
    private final Set<String> cities = Set.of("Delhi", "Goa");
    private final Checkout.Product hotel = new Checkout.Product("hotel", "Palm", "Goa", "14:00", 4720);
    private final Checkout.Product flight = new Checkout.Product("flight", "Skyline · SK 482", "", "05:15", 2850);
    private final Checkout.Product cab = new Checkout.Product("cab", "City sedan", "", "06:00", 790);

    private Checkout trip(String from, String city, int people, LocalDate end) {
        return new Checkout("H007", UUID.randomUUID(), from, city, today, end, people, "Asha", true);
    }

    @Test
    void pricesFlightsPerPassengerStaysPerNightAndTransfersPerCar() {
        var ride = trip("Goa airport", "Goa", 4, null).quote(cab, cities, today);
        assertEquals(790, ride.amount());
        assertTrue(ride.details().containsKey("driver"));
        var stay = trip("", "Goa", 2, today.plusDays(3)).quote(hotel, cities, today);
        assertEquals(18408, stay.amount());
        assertFalse(stay.details().containsKey("flight"));
        var fare = trip("Delhi", "Goa", 2, null).quote(flight, cities, today);
        assertEquals(5700, fare.amount());
        assertTrue(fare.details().containsKey("flight"));
    }

    @Test
    void rejectsInvalidRoutesDatesAndOccupancy() {
        var day = today.plusDays(1);
        assertThrows(ResponseStatusException.class, () -> trip("", "Goa", 1, today).quote(hotel, cities, today));
        assertThrows(ResponseStatusException.class, () -> trip("", "Delhi", 1, day).quote(hotel, cities, today));
        assertThrows(ResponseStatusException.class, () -> trip("", "Goa", 5, day).quote(hotel, cities, today));
        assertThrows(ResponseStatusException.class, () -> trip("Delhi", "Delhi", 1, null).quote(flight, cities, today));
        assertThrows(ResponseStatusException.class, () -> trip("Delhi", "Goa", 1, null).quote(flight, cities, day));
        assertThrows(ResponseStatusException.class, () -> trip("Nowhere", "Goa", 1, null).quote(flight, cities, today));
        assertThrows(ResponseStatusException.class, () -> trip("Delhi airport", "Goa", 1, null).quote(cab, cities, today));
    }
}
