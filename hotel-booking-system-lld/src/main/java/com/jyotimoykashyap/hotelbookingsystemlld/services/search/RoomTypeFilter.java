package com.jyotimoykashyap.hotelbookingsystemlld.services.search;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchCriteria;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;

/**
 * Pluggable room-type-level search filter evaluated with computed date-range availability.
 */
public interface RoomTypeFilter {
    boolean matches(RoomType roomType, int availableRooms, SearchCriteria criteria);
}
