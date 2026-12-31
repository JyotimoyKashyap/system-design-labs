package com.jyotimoykashyap.hotelbookingsystemlld.services.search;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchCriteria;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import org.springframework.stereotype.Component;

@Component
public class GuestCapacityFilter implements RoomTypeFilter {

    @Override
    public boolean matches(RoomType roomType, int availableRooms, SearchCriteria criteria) {
        return roomType.getMaxGuests() >= criteria.guests();
    }
}
