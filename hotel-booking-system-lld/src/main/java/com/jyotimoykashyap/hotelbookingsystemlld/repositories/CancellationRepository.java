package com.jyotimoykashyap.hotelbookingsystemlld.repositories;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.Cancellation;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface CancellationRepository extends JpaRepository<Cancellation, String> {

    Optional<Cancellation> findByBookingId(String bookingId);

    boolean existsByBookingId(String bookingId);
}
