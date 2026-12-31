package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateOwnerRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateOwnerResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Owner;
import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.OwnerRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class OwnerServiceTest {

    @Mock
    private OwnerRepository ownerRepository;

    @InjectMocks
    private OwnerService ownerService;

    @Test
    void createOwnerNormalizesInputAndPersists() {
        CreateOwnerRequest request = new CreateOwnerRequest(
                " Leela Hospitality Group ",
                " Onboarding@Leela.Example ",
                " +91-9876543210 "
        );
        when(ownerRepository.existsByEmailIgnoreCase("onboarding@leela.example")).thenReturn(false);
        when(ownerRepository.save(any(Owner.class))).thenAnswer(invocation -> {
            Owner owner = invocation.getArgument(0);
            ReflectionTestUtils.setField(owner, "id", "own_01");
            return owner;
        });

        CreateOwnerResponse response = ownerService.createOwner(request);

        assertThat(response.ownerId()).isEqualTo("own_01");
        assertThat(response.name()).isEqualTo("Leela Hospitality Group");

        ArgumentCaptor<Owner> captor = ArgumentCaptor.forClass(Owner.class);
        verify(ownerRepository).save(captor.capture());
        assertThat(captor.getValue().getEmail()).isEqualTo("onboarding@leela.example");
        assertThat(captor.getValue().getPhone()).isEqualTo("+91-9876543210");
    }

    @Test
    void createOwnerThrowsConflictWhenEmailAlreadyExists() {
        CreateOwnerRequest request = new CreateOwnerRequest("Leela", "onboarding@leela.example", "+91-9876543210");
        when(ownerRepository.existsByEmailIgnoreCase("onboarding@leela.example")).thenReturn(true);

        assertThatThrownBy(() -> ownerService.createOwner(request))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("onboarding@leela.example");

        verify(ownerRepository, never()).save(any());
    }
}
