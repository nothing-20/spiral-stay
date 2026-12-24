package in.spiralworld.spiralstay;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.ViewParent;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySystemBarSafeInsets();
    }

    /**
     * Enforces non-overlapping status bar, display cutout, and navigation bar padding on Android 15/16 (targetSdk 36)
     * without conflicting with Capacitor Keyboard's android.R.id.content WindowInsets listener.
     */
    private void applySystemBarSafeInsets() {
        if (this.bridge == null || this.bridge.getWebView() == null) {
            return;
        }
        ViewParent parent = this.bridge.getWebView().getParent();
        if (!(parent instanceof View)) {
            return;
        }
        final View hostContainer = (View) parent;
        int nightModeFlags = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        boolean isNight = nightModeFlags == Configuration.UI_MODE_NIGHT_YES;
        hostContainer.setBackgroundColor(isNight ? Color.parseColor("#09090B") : Color.WHITE);

        ViewCompat.setOnApplyWindowInsetsListener(hostContainer, (view, insets) -> {
            Insets safeBars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            view.setPadding(safeBars.left, safeBars.top, safeBars.right, safeBars.bottom);
            return insets;
        });
        ViewCompat.requestApplyInsets(hostContainer);
    }
}
