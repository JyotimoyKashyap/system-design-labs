package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomInventory;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.RoomInventoryRepository;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class RoomInventoryService {

    private final RoomInventoryRepository roomInventoryRepository;

    public RoomInventoryService(RoomInventoryRepository roomInventoryRepository) {
        this.roomInventoryRepository = roomInventoryRepository;
    }

    /**
     * Atomically reserves {@code roomsRequested} across every night in {@code [checkIn, checkOut)}.
     * Must be invoked inside an active transaction; optimistic lock conflicts are retried by callers.
     */
    public void holdRooms(RoomType roomType, LocalDate checkIn, LocalDate checkOut, int roomsRequested) {
        if (roomsRequested < 1) {
            throw new IllegalArgumentException("roomsRequested must be at least 1");
        }
        if (checkIn == null || checkOut == null || !checkIn.isBefore(checkOut)) {
            throw new IllegalArgumentException("Check-out date must be after check-in date");
        }
        if (ChronoUnit.DAYS.between(checkIn, checkOut) > StayDateValidator.MAX_STAY_NIGHTS) {
            throw new IllegalArgumentException(
                    "Stay duration cannot exceed " + StayDateValidator.MAX_STAY_NIGHTS + " nights"
            );
        }
        Map<LocalDate, RoomInventory> existingByDate = roomInventoryRepository
                .findForDateRange(roomType.getId(), checkIn, checkOut)
                .stream()
                .collect(Collectors.toMap(RoomInventory::getStayDate, Function.identity()));

        List<RoomInventory> toSave = new ArrayList<>();
        for (LocalDate date = checkIn; date.isBefore(checkOut); date = date.plusDays(1)) {
            RoomInventory inventory = existingByDate.get(date);
            if (inventory == null) {
                inventory = new RoomInventory(roomType, date, 0);
            }
            inventory.reserve(roomsRequested);
            toSave.add(inventory);
        }
        roomInventoryRepository.saveAll(toSave);
    }

    /**
     * Releases {@code roomsToRelease} across {@code [checkIn, checkOut)} on cancellation or payment failure.
     */
    public void releaseRooms(String roomTypeId, LocalDate checkIn, LocalDate checkOut, int roomsToRelease) {
        List<RoomInventory> existing = roomInventoryRepository.findForDateRange(roomTypeId, checkIn, checkOut);
        for (RoomInventory inventory : existing) {
            inventory.release(roomsToRelease);
        }
        roomInventoryRepository.saveAll(existing);
    }
}
