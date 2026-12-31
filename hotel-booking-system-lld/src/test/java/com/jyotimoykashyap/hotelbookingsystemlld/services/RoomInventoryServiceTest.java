package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomInventory;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.RoomInventoryRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RoomInventoryServiceTest {

    @Mock
    private RoomInventoryRepository roomInventoryRepository;

    @InjectMocks
    private RoomInventoryService roomInventoryService;

    @Test
    void holdRoomsUpdatesExistingAndCreatesMissingDateRows() {
        RoomType roomType = roomType("rt_1", 10);
        LocalDate dec10 = LocalDate.of(2026, 12, 10);
        LocalDate dec11 = LocalDate.of(2026, 12, 11);
        LocalDate dec12 = LocalDate.of(2026, 12, 12);

        RoomInventory existingDec10 = new RoomInventory(roomType, dec10, 4);
        when(roomInventoryRepository.findForDateRange("rt_1", dec10, dec12)).thenReturn(List.of(existingDec10));

        roomInventoryService.holdRooms(roomType, dec10, dec12, 2);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<RoomInventory>> captor = ArgumentCaptor.forClass(List.class);
        verify(roomInventoryRepository).saveAll(captor.capture());

        List<RoomInventory> saved = captor.getValue();
        assertThat(saved).hasSize(2);
        assertThat(saved.get(0).getStayDate()).isEqualTo(dec10);
        assertThat(saved.get(0).getBookedRooms()).isEqualTo(6);
        assertThat(saved.get(1).getStayDate()).isEqualTo(dec11);
        assertThat(saved.get(1).getBookedRooms()).isEqualTo(2);
    }

    @Test
    void holdRoomsThrowsConflictWhenAnyNightExceedsTotalInventory() {
        RoomType roomType = roomType("rt_1", 5);
        LocalDate dec10 = LocalDate.of(2026, 12, 10);
        LocalDate dec12 = LocalDate.of(2026, 12, 12);

        RoomInventory existingDec11 = new RoomInventory(roomType, LocalDate.of(2026, 12, 11), 4);
        when(roomInventoryRepository.findForDateRange("rt_1", dec10, dec12)).thenReturn(List.of(existingDec11));

        assertThatThrownBy(() -> roomInventoryService.holdRooms(roomType, dec10, dec12, 2))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("2026-12-11");

        verify(roomInventoryRepository, never()).saveAll(any());
    }

    @Test
    void holdRoomsPreventsIntegerOverflowBypassWithMaxIntRoomsRequested() {
        RoomType roomType = roomType("rt_1", 10);
        LocalDate dec10 = LocalDate.of(2026, 12, 10);
        LocalDate dec11 = LocalDate.of(2026, 12, 11);

        RoomInventory existingDec10 = new RoomInventory(roomType, dec10, 1);
        when(roomInventoryRepository.findForDateRange("rt_1", dec10, dec11)).thenReturn(List.of(existingDec10));

        assertThatThrownBy(() -> roomInventoryService.holdRooms(roomType, dec10, dec11, Integer.MAX_VALUE))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("Insufficient inventory");

        verify(roomInventoryRepository, never()).saveAll(any());
    }

    @Test
    void holdRoomsRejectsStayExceedingMaxNights() {
        RoomType roomType = roomType("rt_1", 10);
        LocalDate dec10 = LocalDate.of(2026, 12, 10);

        assertThatThrownBy(() -> roomInventoryService.holdRooms(roomType, dec10, dec10.plusDays(91), 1))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("90 nights");

        verify(roomInventoryRepository, never()).saveAll(any());
    }

    @Test
    void holdRoomsAllowsExactRemainingAndExactMaxNightsAndRejectsInvalidInputs() {
        RoomType roomType = roomType("rt_1", 5);
        LocalDate dec10 = LocalDate.of(2026, 12, 10);

        // Exact sellout boundary (3 booked + 2 requested == 5 total)
        RoomInventory existing = new RoomInventory(roomType, dec10, 3);
        when(roomInventoryRepository.findForDateRange("rt_1", dec10, dec10.plusDays(1))).thenReturn(List.of(existing));
        roomInventoryService.holdRooms(roomType, dec10, dec10.plusDays(1), 2);
        assertThat(existing.getBookedRooms()).isEqualTo(5);

        // Exact 90 nights allowed
        when(roomInventoryRepository.findForDateRange("rt_1", dec10, dec10.plusDays(90))).thenReturn(List.of());
        roomInventoryService.holdRooms(roomType, dec10, dec10.plusDays(90), 1);

        // Invalid roomsRequested and invalid date range
        assertThatThrownBy(() -> roomInventoryService.holdRooms(roomType, dec10, dec10.plusDays(1), 0))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> roomInventoryService.holdRooms(roomType, dec10, dec10, 1))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void releaseRoomsDecrementsBookedRoomsWithoutGoingNegative() {
        RoomType roomType = roomType("rt_1", 5);
        LocalDate dec10 = LocalDate.of(2026, 12, 10);
        LocalDate dec12 = LocalDate.of(2026, 12, 12);

        RoomInventory inv1 = new RoomInventory(roomType, dec10, 3);
        RoomInventory inv2 = new RoomInventory(roomType, LocalDate.of(2026, 12, 11), 1);
        when(roomInventoryRepository.findForDateRange("rt_1", dec10, dec12)).thenReturn(List.of(inv1, inv2));

        roomInventoryService.releaseRooms("rt_1", dec10, dec12, 2);

        assertThat(inv1.getBookedRooms()).isEqualTo(1);
        assertThat(inv2.getBookedRooms()).isZero();
        verify(roomInventoryRepository).saveAll(List.of(inv1, inv2));
    }

    private RoomType roomType(String id, int totalInventory) {
        RoomType roomType = new RoomType("Deluxe", 3, totalInventory, new BigDecimal("5000.00"));
        ReflectionTestUtils.setField(roomType, "id", id);
        return roomType;
    }
}
