package com.jyotimoykashyap.hotelbookingsystemlld.repositories;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomInventory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;

public interface RoomInventoryRepository extends JpaRepository<RoomInventory, String> {

    @Query("""
            SELECT ri FROM RoomInventory ri
            WHERE ri.roomType.id = :roomTypeId
              AND ri.stayDate >= :from
              AND ri.stayDate < :to
            ORDER BY ri.stayDate ASC
            """)
    List<RoomInventory> findForDateRange(
            @Param("roomTypeId") String roomTypeId,
            @Param("from") LocalDate from,
            @Param("to") LocalDate to
    );

    @Query("""
            SELECT ri.roomType.id AS roomTypeId, COALESCE(MAX(ri.bookedRooms), 0) AS maxBookedRooms
            FROM RoomInventory ri
            WHERE ri.roomType.id IN :roomTypeIds
              AND ri.stayDate >= :from
              AND ri.stayDate < :to
            GROUP BY ri.roomType.id
            """)
    List<RoomTypeMaxBookedProjection> findMaxBookedRoomsByRoomTypeIds(
            @Param("roomTypeIds") Collection<String> roomTypeIds,
            @Param("from") LocalDate from,
            @Param("to") LocalDate to
    );

    interface RoomTypeMaxBookedProjection {
        String getRoomTypeId();

        int getMaxBookedRooms();
    }
}
