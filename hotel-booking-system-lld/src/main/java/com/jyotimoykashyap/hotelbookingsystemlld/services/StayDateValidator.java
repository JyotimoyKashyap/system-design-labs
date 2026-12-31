package com.jyotimoykashyap.hotelbookingsystemlld.services;

import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * Shared stay-date range validation to prevent past-date bookings/searches and unbounded row amplification.
 */
final class StayDateValidator {

    static final int MAX_STAY_NIGHTS = 90;

    private StayDateValidator() {
    }

    static void validateStayDates(LocalDate checkIn, LocalDate checkOut, Clock clock) {
        if (checkIn == null || checkOut == null || !checkIn.isBefore(checkOut)) {
            throw new IllegalArgumentException("Check-out date must be after check-in date");
        }
        if (checkIn.isBefore(LocalDate.now(clock))) {
            throw new IllegalArgumentException("Check-in date cannot be in the past");
        }
        long nights = ChronoUnit.DAYS.between(checkIn, checkOut);
        if (nights > MAX_STAY_NIGHTS) {
            throw new IllegalArgumentException(
                    "Stay duration cannot exceed " + MAX_STAY_NIGHTS + " nights"
            );
        }
    }
}
