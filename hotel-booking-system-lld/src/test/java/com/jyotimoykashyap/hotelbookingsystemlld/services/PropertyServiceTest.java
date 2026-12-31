package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.AddPropertyRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.AddPropertyResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.AddressDto;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.RoomTypeRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Owner;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Property;
import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ResourceNotFoundException;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.OwnerRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.PropertyRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PropertyServiceTest {

    @Mock
    private OwnerRepository ownerRepository;

    @Mock
    private PropertyRepository propertyRepository;

    @InjectMocks
    private PropertyService propertyService;

    @Test
    void addPropertyNormalizesLocationAndAmenitiesAndSavesRoomTypes() {
        Owner owner = new Owner("Leela Group", "owner@leela.example", "+91-9876543210");
        ReflectionTestUtils.setField(owner, "id", "own_01");
        when(ownerRepository.findById("own_01")).thenReturn(Optional.of(owner));

        when(propertyRepository.save(any(Property.class))).thenAnswer(invocation -> {
            Property prop = invocation.getArgument(0);
            ReflectionTestUtils.setField(prop, "id", "prop_101");
            for (int i = 0; i < prop.getRoomTypes().size(); i++) {
                ReflectionTestUtils.setField(prop.getRoomTypes().get(i), "id", "rt_" + (i + 1));
            }
            return prop;
        });

        AddPropertyRequest request = new AddPropertyRequest(
                " Hotel Leela Palace ",
                5,
                new AddressDto(" X Marg ", " Near Gym ", " Banjara Hills ", " Hyderabad ", " 500049 "),
                List.of(" wifi ", "Pool", " "),
                List.of(
                        new RoomTypeRequest(" Deluxe King ", 3, 10, new BigDecimal("5500.00"), List.of(" ac ", "tv")),
                        new RoomTypeRequest("Executive Suite", 4, 4, new BigDecimal("9500.00"), null)
                )
        );

        AddPropertyResponse response = propertyService.addProperty("own_01", request);

        assertThat(response.propertyId()).isEqualTo("prop_101");
        assertThat(response.ownerId()).isEqualTo("own_01");
        assertThat(response.name()).isEqualTo("Hotel Leela Palace");
        assertThat(response.roomTypes()).hasSize(2);
        assertThat(response.roomTypes().get(0).roomTypeId()).isEqualTo("rt_1");
        assertThat(response.roomTypes().get(0).totalInventory()).isEqualTo(10);

        ArgumentCaptor<Property> captor = ArgumentCaptor.forClass(Property.class);
        verify(propertyRepository).save(captor.capture());
        Property saved = captor.getValue();
        assertThat(saved.getAddress().getCity()).isEqualTo("hyderabad");
        assertThat(saved.getAddress().getLocality()).isEqualTo("banjara hills");
        assertThat(saved.getAmenities()).containsExactlyInAnyOrder("WIFI", "POOL");
        assertThat(saved.getRoomTypes().get(0).getAmenities()).containsExactlyInAnyOrder("AC", "TV");
        assertThat(saved.getRoomTypes().get(1).getAmenities()).isEmpty();
    }

    @Test
    void addPropertyThrowsNotFoundWhenOwnerMissing() {
        when(ownerRepository.findById("own_missing")).thenReturn(Optional.empty());

        AddPropertyRequest request = new AddPropertyRequest(
                "Hotel Leela",
                5,
                new AddressDto("X Marg", null, "  ", "Hyderabad", "500049"),
                null,
                List.of(new RoomTypeRequest("Standard", 2, 5, new BigDecimal("3000.00"), null))
        );

        assertThatThrownBy(() -> propertyService.addProperty("own_missing", request))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessageContaining("own_missing");

        verify(propertyRepository, never()).save(any());
    }

    @Test
    void addPropertyHandlesBlankLandmarkAndLocalityAndEmptyAmenities() {
        Owner owner = new Owner("Leela Group", "owner@leela.example", "+91-9876543210");
        ReflectionTestUtils.setField(owner, "id", "own_01");
        when(ownerRepository.findById("own_01")).thenReturn(Optional.of(owner));
        when(propertyRepository.save(any(Property.class))).thenAnswer(inv -> {
            Property p = inv.getArgument(0);
            ReflectionTestUtils.setField(p, "id", "prop_102");
            return p;
        });

        AddPropertyRequest request = new AddPropertyRequest(
                "Hotel Leela",
                4,
                new AddressDto("X Marg", "   ", "   ", "Hyderabad", "500049"),
                List.of(),
                List.of(new RoomTypeRequest("Standard", 2, 5, new BigDecimal("3000.00"), List.of()))
        );

        propertyService.addProperty("own_01", request);

        ArgumentCaptor<Property> captor = ArgumentCaptor.forClass(Property.class);
        verify(propertyRepository).save(captor.capture());
        Property saved = captor.getValue();
        assertThat(saved.getAddress().getLandmark()).isNull();
        assertThat(saved.getAddress().getLocality()).isNull();
        assertThat(saved.getAmenities()).isEmpty();
    }
}
