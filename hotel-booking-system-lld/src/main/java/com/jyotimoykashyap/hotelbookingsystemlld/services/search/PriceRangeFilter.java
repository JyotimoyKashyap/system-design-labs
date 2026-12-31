package com.jyotimoykashyap.hotelbookingsystemlld.services.search;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchCriteria;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;

@Component
public class PriceRangeFilter implements RoomTypeFilter {

    @Override
    public boolean matches(RoomType roomType, int availableRooms, SearchCriteria criteria) {
        BigDecimal price = roomType.getBasePricePerNight();
        if (criteria.minPrice() != null && price.compareTo(criteria.minPrice()) < 0) {
            return false;
        }
        return criteria.maxPrice() == null || price.compareTo(criteria.maxPrice()) <= 0;
    }
}
