package com.jyotimoykashyap.hotelbookingsystemlld.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

@Embeddable
public class Address {

    @Column(name = "street_address", nullable = false, length = 255)
    private String streetAddress;

    @Column(name = "landmark", length = 255)
    private String landmark;

    @Column(name = "locality", length = 120)
    private String locality;

    @Column(name = "city", nullable = false, length = 120)
    private String city;

    @Column(name = "pincode", nullable = false, length = 20)
    private String pincode;

    protected Address() {
    }

    public Address(String streetAddress, String landmark, String locality, String city, String pincode) {
        this.streetAddress = streetAddress;
        this.landmark = landmark;
        this.locality = locality;
        this.city = city;
        this.pincode = pincode;
    }

    public String getStreetAddress() {
        return streetAddress;
    }

    public void setStreetAddress(String streetAddress) {
        this.streetAddress = streetAddress;
    }

    public String getLandmark() {
        return landmark;
    }

    public void setLandmark(String landmark) {
        this.landmark = landmark;
    }

    public String getLocality() {
        return locality;
    }

    public void setLocality(String locality) {
        this.locality = locality;
    }

    public String getCity() {
        return city;
    }

    public void setCity(String city) {
        this.city = city;
    }

    public String getPincode() {
        return pincode;
    }

    public void setPincode(String pincode) {
        this.pincode = pincode;
    }
}
