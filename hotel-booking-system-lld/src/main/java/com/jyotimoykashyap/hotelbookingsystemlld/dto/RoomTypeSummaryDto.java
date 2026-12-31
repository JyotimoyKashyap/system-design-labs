package com.jyotimoykashyap.hotelbookingsystemlld.dto;

public record RoomTypeSummaryDto(
        String roomTypeId,
        String name,
        int totalInventory
) {
}
