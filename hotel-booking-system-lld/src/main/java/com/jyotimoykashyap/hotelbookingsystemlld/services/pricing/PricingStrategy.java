package com.jyotimoykashyap.hotelbookingsystemlld.services.pricing;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;

import java.math.BigDecimal;
import java.time.LocalDate;

public interface PricingStrategy {

    BigDecimal calculateTotal(RoomType roomType, LocalDate checkIn, LocalDate checkOut, int roomsRequested);
}
