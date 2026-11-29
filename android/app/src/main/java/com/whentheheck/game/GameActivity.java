package com.whentheheck.game;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

public final class GameActivity extends Activity {
    private static final String GAME_HOST = "when-the-heck-production.up.railway.app";
    private static final String HOME = "https://" + GAME_HOST + "/";
    private WebView game;
    private ProgressBar loading;
    private AlertDialog connectionError;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.rgb(36, 33, 29));
        frame.setFitsSystemWindows(true);
        setContentView(frame);

        game = new WebView(this);
        game.setBackgroundColor(Color.rgb(245, 230, 200));
        frame.addView(game, new FrameLayout.LayoutParams(-1, -1));
        loading = new ProgressBar(this);
        int size = Math.round(40 * getResources().getDisplayMetrics().density);
        frame.addView(loading, new FrameLayout.LayoutParams(size, size, Gravity.CENTER));

        WebSettings settings = game.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(game, false);
        game.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (isGame(url)) return false;
                if (request.isForMainFrame() && "https".equals(url.getScheme()) && request.hasGesture()) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (ActivityNotFoundException e) {
                        Toast.makeText(GameActivity.this, "No browser available for this link.", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }

            @Override public void onPageFinished(WebView view, String url) {
                loading.setVisibility(View.GONE);
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showRetry();
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 400) showRetry();
            }
        });
        if (state == null || game.restoreState(state) == null) game.loadUrl(HOME);
    }

    private static boolean isGame(Uri url) {
        return "https".equals(url.getScheme()) && GAME_HOST.equalsIgnoreCase(url.getHost())
            && (url.getPort() == -1 || url.getPort() == 443) && url.getUserInfo() == null;
    }

    private void showRetry() {
        if (isFinishing() || isDestroyed() || (connectionError != null && connectionError.isShowing())) return;
        loading.setVisibility(View.GONE);
        connectionError = new AlertDialog.Builder(this)
            .setTitle("Signal interrupted")
            .setMessage("Check your internet connection, then try the game again.")
            .setPositiveButton("Try again", (dialog, which) -> {
                loading.setVisibility(View.VISIBLE);
                game.loadUrl(HOME);
            })
            .setNegativeButton("Close", (dialog, which) -> finish())
            .show();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        game.saveState(state);
        super.onSaveInstanceState(state);
    }
    @Override protected void onPause() { game.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); game.onResume(); }
    @Override public void onBackPressed() {
        if (game.canGoBack()) game.goBack();
        else super.onBackPressed();
    }
    @Override protected void onDestroy() {
        if (connectionError != null) connectionError.dismiss();
        ((ViewGroup) game.getParent()).removeView(game);
        game.destroy();
        super.onDestroy();
    }
}
