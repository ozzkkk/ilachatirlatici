package com.ozzkkk.ilactakip;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

import com.ozzkkk.ilactakip.alarm.AlarmPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Tam ekran alarm köprüsü (kilit ekranında çalan ilaç/randevu alarmı).
        registerPlugin(AlarmPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
