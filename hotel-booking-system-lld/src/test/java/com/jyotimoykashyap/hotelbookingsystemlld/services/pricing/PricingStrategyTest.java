package com.jyotimoykashyap.hotelbookingsystemlld.services.pricing;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

class PricingStrategyTest {

    private final PricingStrategy strategy = new BaseFlatPricingStrategy();

    @Test
    void calculatesTotalAcrossNightsAndRooms() {
        RoomType roomType = new RoomType("Deluxe", 2, 5, new BigDecimal("3500.50"));

        BigDecimal singleRoomThreeNights = strategy.calculateTotal(
                roomType, LocalDate.of(2026, 12, 10), LocalDate.of(2026, 12, 13), 1
        );
        BigDecimal twoRoomsThreeNights = strategy.calculateTotal(
                roomType, LocalDate.of(2026, 12, 10), LocalDate.of(2026, 12, 13), 2
        );

        assertThat(singleRoomThreeNights).isEqualByComparingTo("10501.50");
        assertThat(twoRoomsThreeNights).isEqualByComparingTo("21003.00");
    }
}
