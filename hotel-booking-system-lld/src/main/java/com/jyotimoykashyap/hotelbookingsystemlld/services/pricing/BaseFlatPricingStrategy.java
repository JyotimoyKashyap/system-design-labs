package com.jyotimoykashyap.hotelbookingsystemlld.services.pricing;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

@Component
public class BaseFlatPricingStrategy implements PricingStrategy {

    @Override
    public BigDecimal calculateTotal(RoomType roomType, LocalDate checkIn, LocalDate checkOut, int roomsRequested) {
        long nights = ChronoUnit.DAYS.between(checkIn, checkOut);
        return roomType.getBasePricePerNight()
                .multiply(BigDecimal.valueOf(nights))
                .multiply(BigDecimal.valueOf(roomsRequested))
                .setScale(2, RoundingMode.HALF_UP);
    }
}
