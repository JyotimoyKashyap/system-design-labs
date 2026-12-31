package com.jyotimoykashyap.hotelbookingsystemlld.entities;

import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RoomInventoryAndTypeTest {

    @Test
    void roomInventoryEnforcesCapacityAndFloorsReleaseAtZero() {
        RoomType roomType = new RoomType("Deluxe", 2, 5, new BigDecimal("4000.00"));
        RoomInventory inventory = new RoomInventory(roomType, LocalDate.of(2026, 12, 10), 2);

        inventory.reserve(3);
        assertThat(inventory.getBookedRooms()).isEqualTo(5);

        assertThatThrownBy(() -> inventory.reserve(1))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("Insufficient inventory");

        inventory.release(2);
        assertThat(inventory.getBookedRooms()).isEqualTo(3);

        inventory.release(10);
        assertThat(inventory.getBookedRooms()).isZero();
    }

    @Test
    void roomTypeComputesAvailableRoomsAndValidatesGuestCapacity() {
        RoomType roomType = new RoomType("Suite", 3, 4, new BigDecimal("6000.00"));

        assertThat(roomType.availableRooms(1)).isEqualTo(3);
        assertThat(roomType.availableRooms(10)).isZero();

        roomType.ensureCanAccommodate(2, 6);

        assertThatThrownBy(() -> roomType.ensureCanAccommodate(2, 7))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("at most 6 guests");
    }
}
