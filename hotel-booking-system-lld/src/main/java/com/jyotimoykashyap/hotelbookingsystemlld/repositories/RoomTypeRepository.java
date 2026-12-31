package com.jyotimoykashyap.hotelbookingsystemlld.repositories;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface RoomTypeRepository extends JpaRepository<RoomType, String> {

    List<RoomType> findByPropertyId(String propertyId);

    Optional<RoomType> findByIdAndPropertyId(String id, String propertyId);
}
