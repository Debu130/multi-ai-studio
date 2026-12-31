package com.multiai.studio;

import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.SweepGradient;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.text.Editable;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.transition.AutoTransition;
import android.transition.TransitionManager;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.animation.LinearInterpolator;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

public class MainActivity extends AppCompatActivity {

    private static final String PREFS_NAME = "multi_ai_prefs";
    private static final String KEY_PANES = "saved_panes_v2";
    private static final String KEY_BANNER_DISMISSED = "local_banner_dismissed_v1";
    private static final String KEY_DARK_MODE = "dark_mode_v1";
    private static final int FILE_CHOOSER_REQUEST = 1001;

    private static final String MOBILE_CHROME_UA =
            "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36";
    private static final String DESKTOP_CHROME_UA =
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";

    private static final Map<String, String> NATIVE_APP_PACKAGES = new HashMap<>();
    static {
        NATIVE_APP_PACKAGES.put("chatgpt", "com.openai.chatgpt");
        NATIVE_APP_PACKAGES.put("gemini", "com.google.android.apps.bard");
        NATIVE_APP_PACKAGES.put("claude", "com.anthropic.claude");
        NATIVE_APP_PACKAGES.put("perplexity", "ai.perplexity.app.android");
        NATIVE_APP_PACKAGES.put("deepseek", "com.deepseek.chat");
        NATIVE_APP_PACKAGES.put("grok", "ai.x.grok");
        NATIVE_APP_PACKAGES.put("copilot", "com.microsoft.copilot");
        NATIVE_APP_PACKAGES.put("poe", "com.quora.poe");
    }

    private static class DirectoryEntry {
        final String id;
        final String name;
        final String url;
        final String subtitle;
        final int accentColor;

        DirectoryEntry(String id, String name, String url, String subtitle, int accentColor) {
            this.id = id;
            this.name = name;
            this.url = url;
            this.subtitle = subtitle;
            this.accentColor = accentColor;
        }
    }

    private static final DirectoryEntry[] AI_DIRECTORY = new DirectoryEntry[]{
            new DirectoryEntry("chatgpt", "ChatGPT", "https://chatgpt.com", "OpenAI · Free / Plus / Pro", Color.parseColor("#10A37F")),
            new DirectoryEntry("gemini", "Gemini", "https://gemini.google.com/app", "Google · Free / Advanced / Ultra", Color.parseColor("#1A73E8")),
            new DirectoryEntry("claude", "Claude", "https://claude.ai", "Anthropic · Free / Pro / Max", Color.parseColor("#D97706")),
            new DirectoryEntry("perplexity", "Perplexity", "https://www.perplexity.ai", "Web search · Free / Pro", Color.parseColor("#007B83")),
            new DirectoryEntry("groq", "Groq", "https://console.groq.com/playground", "GroqCloud Playground · Fast LPUs", Color.parseColor("#F55036")),
            new DirectoryEntry("grok", "Grok", "https://grok.com", "xAI · Free / SuperGrok", Color.parseColor("#1F1F1F")),
            new DirectoryEntry("deepseek", "DeepSeek", "https://chat.deepseek.com", "DeepSeek V4 & Flash", Color.parseColor("#4D6BFE")),
            new DirectoryEntry("copilot", "Copilot", "https://copilot.microsoft.com", "Microsoft Copilot", Color.parseColor("#0078D4")),
            new DirectoryEntry("mistral", "Le Chat", "https://chat.mistral.ai", "Mistral AI · Free / Pro", Color.parseColor("#FA520F")),
            new DirectoryEntry("meta", "Meta AI", "https://www.meta.ai", "Llama by Meta", Color.parseColor("#0668E1")),
            new DirectoryEntry("openrouter", "OpenRouter", "https://openrouter.ai/chat", "100+ free & paid models", Color.parseColor("#6366F1")),
            new DirectoryEntry("poe", "Poe", "https://poe.com", "Multi-model bots", Color.parseColor("#5B4FE9")),
            new DirectoryEntry("huggingchat", "HuggingChat", "https://huggingface.co/chat", "Open-source models", Color.parseColor("#FF9D00")),
            new DirectoryEntry("qwen", "Qwen Chat", "https://chat.qwen.ai", "Alibaba Qwen models", Color.parseColor("#6366F1")),
            new DirectoryEntry("you", "You.com", "https://you.com", "AI search & research", Color.parseColor("#3B82F6")),
            new DirectoryEntry("kimi", "Kimi", "https://www.kimi.ai/en", "Long-context assistant", Color.parseColor("#0EA5E9")),
            new DirectoryEntry("pi", "Pi", "https://pi.ai", "Inflection conversational AI", Color.parseColor("#16A34A"))
    };

    private static class NeuralOrbitView extends View {
        private final Paint ringPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint arcPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint nodePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final RectF arcRect = new RectF();
        private final boolean compact;
        private float angle = 0f;
        private float ripple = 0f;
        private ValueAnimator animator;

        NeuralOrbitView(Context context, boolean compact) {
            super(context);
            this.compact = compact;
            ringPaint.setStyle(Paint.Style.STROKE);
            ringPaint.setStrokeWidth(compact ? 3f : 4f);
            arcPaint.setStyle(Paint.Style.STROKE);
            arcPaint.setStrokeCap(Paint.Cap.ROUND);
            arcPaint.setStrokeWidth(compact ? 4.5f : 6.5f);
            nodePaint.setStyle(Paint.Style.FILL);
            nodePaint.setColor(Color.parseColor("#7DD3FC"));
        }

        void startAnimation() {
            if (animator != null && animator.isRunning()) return;
            animator = ValueAnimator.ofFloat(0f, 1f);
            animator.setDuration(compact ? 1400 : 2200);
            animator.setRepeatCount(ValueAnimator.INFINITE);
            animator.setInterpolator(new LinearInterpolator());
            animator.addUpdateListener(anim -> {
                float v = (float) anim.getAnimatedValue();
                angle = v * 360f;
                ripple = v;
                invalidate();
            });
            animator.start();
        }

        void stopAnimation() {
            if (animator != null) {
                animator.cancel();
                animator = null;
            }
            invalidate();
        }

        @Override
        protected void onAttachedToWindow() {
            super.onAttachedToWindow();
            if (getVisibility() == View.VISIBLE && !compact) {
                startAnimation();
            }
        }

        @Override
        protected void onDetachedFromWindow() {
            stopAnimation();
            super.onDetachedFromWindow();
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float cx = getWidth() / 2f;
            float cy = getHeight() / 2f;
            float maxR = Math.min(cx, cy);
            if (maxR <= 0) return;

            if (!compact) {
                for (int i = 0; i < 2; i++) {
                    float p = (ripple + i * 0.5f) % 1f;
                    float r = maxR * (0.48f + p * 0.48f);
                    int alpha = (int) ((1f - p) * 110);
                    ringPaint.setColor(Color.argb(alpha, 56, 189, 248));
                    canvas.drawCircle(cx, cy, r, ringPaint);
                }
                ringPaint.setColor(Color.argb(45, 125, 211, 252));
                canvas.drawCircle(cx, cy, maxR * 0.68f, ringPaint);
            }

            float arcR = compact ? maxR * 0.88f : maxR * 0.60f;
            arcRect.set(cx - arcR, cy - arcR, cx + arcR, cy + arcR);
            canvas.save();
            canvas.rotate(angle, cx, cy);
            Shader sweep = new SweepGradient(
                    cx, cy,
                    new int[]{
                            Color.TRANSPARENT,
                            Color.argb(60, 26, 115, 232),
                            Color.parseColor("#38BDF8"),
                            Color.parseColor("#BAE6FD")
                    },
                    new float[]{0f, 0.55f, 0.88f, 1f}
            );
            arcPaint.setShader(sweep);
            canvas.drawArc(arcRect, 0, 340, false, arcPaint);

            if (!compact) {
                canvas.drawCircle(cx + arcR, cy, 7f, nodePaint);
                nodePaint.setAlpha(140);
                canvas.drawCircle(cx - arcR * 0.68f, cy + arcR * 0.68f, 4.5f, nodePaint);
                nodePaint.setAlpha(255);
            }
            canvas.restore();
        }
    }

    private static class ShimmerBarView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private float progress = 0f;
        private ValueAnimator animator;

        ShimmerBarView(Context context) {
            super(context);
        }

        void start() {
            if (animator != null && animator.isRunning()) return;
            animator = ValueAnimator.ofFloat(-0.5f, 1.5f);
            animator.setDuration(1300);
            animator.setRepeatCount(ValueAnimator.INFINITE);
            animator.setInterpolator(new LinearInterpolator());
            animator.addUpdateListener(a -> {
                progress = (float) a.getAnimatedValue();
                invalidate();
            });
            animator.start();
        }

        void stop() {
            if (animator != null) {
                animator.cancel();
                animator = null;
            }
        }

        @Override
        protected void onDetachedFromWindow() {
            stop();
            super.onDetachedFromWindow();
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float w = getWidth();
            float h = getHeight();
            if (w <= 0 || h <= 0) return;

            paint.setShader(null);
            paint.setColor(Color.argb(38, 255, 255, 255));
            canvas.drawRoundRect(0, 0, w, h, h / 2f, h / 2f, paint);

            float segW = w * 0.45f;
            float left = (progress - 0.5f) * w;
            paint.setShader(new LinearGradient(
                    left, 0, left + segW, 0,
                    new int[]{Color.TRANSPARENT, Color.parseColor("#38BDF8"), Color.parseColor("#1A73E8"), Color.TRANSPARENT},
                    null, Shader.TileMode.CLAMP));
            canvas.drawRoundRect(Math.max(0, left), 0, Math.min(w, left + segW), h, h / 2f, h / 2f, paint);
        }
    }

    private static class AIPaneItem {
        String id;
        String name;
        String url;
        int accentColor;
        boolean enabled = true;
        boolean loading = false;
        boolean desktopMode = false;
        WebView webView;
        LinearLayout cardView;
        LinearLayout headerView;
        TextView nameView;
        TextView statusBadge;
        ProgressBar progressBar;
        TextView chipView;
    }

    private final List<AIPaneItem> panes = new ArrayList<>();
    private boolean gridMode = true;
    private boolean darkMode = false;
    private int focusedIndex = 0;

    private FrameLayout rootFrame;
    private LinearLayout mainLayout;
    private LinearLayout workspaceContainer;
    private ScrollView workspaceScroll;
    private LinearLayout chipBar;
    private LinearLayout infoBanner;
    private LinearLayout pillBar;
    private TextView titleView;
    private TextView modeToggleBtn;
    private TextView themeToggleBtn;
    private TextView countBadge;
    private EditText promptInput;
    private NeuralOrbitView headerSpinner;
    private ValueCallback<Uri[]> filePathCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        setTheme(R.style.AppTheme_NoActionBar);
        super.onCreate(savedInstanceState);

        darkMode = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getBoolean(KEY_DARK_MODE, false);

        try {
            CookieManager.getInstance().setAcceptCookie(true);
        } catch (Throwable ignored) {
        }

        buildMaterial3Layout();
        loadSavedOrDefaultPanes();
        renderAllPanes();
        showLaunchLoadingAnimation();
    }

    @Override
    protected void onPause() {
        flushCookiesSafe();
        super.onPause();
    }

    @Override
    protected void onStop() {
        flushCookiesSafe();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        flushCookiesSafe();
        for (AIPaneItem p : panes) {
            if (p.webView != null) {
                try {
                    ViewGroup parent = (ViewGroup) p.webView.getParent();
                    if (parent != null) parent.removeView(p.webView);
                    p.webView.destroy();
                } catch (Throwable ignored) {
                }
                p.webView = null;
            }
        }
        super.onDestroy();
    }

    private void flushCookiesSafe() {
        try {
            CookieManager.getInstance().flush();
        } catch (Throwable ignored) {
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST && filePathCallback != null) {
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                String dataString = data.getDataString();
                if (dataString != null) {
                    results = new Uri[]{Uri.parse(dataString)};
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    private int dp(int value) {
        return (int) TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics());
    }

    private int bgCanvas() {
        return Color.parseColor(darkMode ? "#131314" : "#F0F4F9");
    }

    private int bgCard() {
        return Color.parseColor(darkMode ? "#1E1F20" : "#FFFFFF");
    }

    private int bgCardHeader() {
        return Color.parseColor(darkMode ? "#282A2C" : "#F8FAFD");
    }

    private int borderSubtle() {
        return Color.parseColor(darkMode ? "#3C4043" : "#E1E3E1");
    }

    private int textPrimary() {
        return Color.parseColor(darkMode ? "#E3E3E3" : "#1F1F1F");
    }

    private int textSecondary() {
        return Color.parseColor(darkMode ? "#C4C7C5" : "#444746");
    }

    private int accentContainer() {
        return Color.parseColor(darkMode ? "#004A77" : "#D3E3FD");
    }

    private int onAccentContainer() {
        return Color.parseColor(darkMode ? "#C2E7FF" : "#041E49");
    }

    private int primaryBlue() {
        return Color.parseColor(darkMode ? "#A8C7FA" : "#0B57D0");
    }

    private GradientDrawable roundedBg(int color, int radiusDp, int strokeColor, int strokeDp) {
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(color);
        gd.setCornerRadius(dp(radiusDp));
        if (strokeDp > 0) {
            gd.setStroke(dp(strokeDp), strokeColor);
        }
        return gd;
    }

    private void buildMaterial3Layout() {
        rootFrame = new FrameLayout(this);
        rootFrame.setBackgroundColor(bgCanvas());
        rootFrame.setFitsSystemWindows(true);

        mainLayout = new LinearLayout(this);
        mainLayout.setOrientation(LinearLayout.VERTICAL);

        // Top App Bar
        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setPadding(dp(12), dp(10), dp(12), dp(6));

        FrameLayout logoFrame = new FrameLayout(this);
        headerSpinner = new NeuralOrbitView(this, true);
        headerSpinner.setVisibility(View.INVISIBLE);
        logoFrame.addView(headerSpinner, new FrameLayout.LayoutParams(dp(36), dp(36), Gravity.CENTER));

        ImageView headerLogo = new ImageView(this);
        headerLogo.setImageResource(R.drawable.app_logo);
        logoFrame.addView(headerLogo, new FrameLayout.LayoutParams(dp(28), dp(28), Gravity.CENTER));

        LinearLayout.LayoutParams logoLp = new LinearLayout.LayoutParams(dp(36), dp(36));
        logoLp.setMarginEnd(dp(6));
        topBar.addView(logoFrame, logoLp);

        titleView = new TextView(this);
        titleView.setText("Multi-AI");
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
        titleView.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        titleView.setTextColor(textPrimary());
        topBar.addView(titleView);

        countBadge = new TextView(this);
        countBadge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        countBadge.setTextColor(textSecondary());
        countBadge.setBackground(roundedBg(bgCard(), 99, borderSubtle(), 1));
        countBadge.setPadding(dp(10), dp(4), dp(10), dp(4));
        LinearLayout.LayoutParams badgeLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        badgeLp.setMarginStart(dp(8));
        topBar.addView(countBadge, badgeLp);

        View spacer = new View(this);
        topBar.addView(spacer, new LinearLayout.LayoutParams(0, 1, 1f));

        themeToggleBtn = new TextView(this);
        themeToggleBtn.setText(darkMode ? "☀" : "☾");
        themeToggleBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        themeToggleBtn.setGravity(Gravity.CENTER);
        themeToggleBtn.setTextColor(textSecondary());
        themeToggleBtn.setBackground(roundedBg(bgCard(), 99, borderSubtle(), 1));
        LinearLayout.LayoutParams themeLp = new LinearLayout.LayoutParams(dp(34), dp(34));
        themeLp.setMarginEnd(dp(6));
        themeToggleBtn.setOnClickListener(v -> toggleTheme());
        topBar.addView(themeToggleBtn, themeLp);

        modeToggleBtn = new TextView(this);
        modeToggleBtn.setText("Grid");
        modeToggleBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        modeToggleBtn.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        modeToggleBtn.setTextColor(onAccentContainer());
        modeToggleBtn.setBackground(roundedBg(accentContainer(), 99, 0, 0));
        modeToggleBtn.setPadding(dp(12), dp(7), dp(12), dp(7));
        modeToggleBtn.setOnClickListener(v -> {
            gridMode = !gridMode;
            modeToggleBtn.setText(gridMode ? "Grid" : "Focus");
            updateLayoutVisibility();
        });
        topBar.addView(modeToggleBtn);

        TextView manageBtn = new TextView(this);
        manageBtn.setText("+ AIs");
        manageBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        manageBtn.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        manageBtn.setTextColor(Color.parseColor(darkMode ? "#062E6F" : "#FFFFFF"));
        manageBtn.setBackground(roundedBg(primaryBlue(), 99, 0, 0));
        manageBtn.setPadding(dp(14), dp(7), dp(14), dp(7));
        LinearLayout.LayoutParams addLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        addLp.setMarginStart(dp(6));
        manageBtn.setOnClickListener(v -> showAIDirectoryDialog());
        topBar.addView(manageBtn, addLp);

        mainLayout.addView(topBar);

        // One-time local-account onboarding banner (dismissible)
        boolean bannerDismissed = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .getBoolean(KEY_BANNER_DISMISSED, false);
        infoBanner = new LinearLayout(this);
        infoBanner.setOrientation(LinearLayout.HORIZONTAL);
        infoBanner.setGravity(Gravity.CENTER_VERTICAL);
        infoBanner.setBackground(roundedBg(accentContainer(), 14, 0, 0));
        infoBanner.setPadding(dp(12), dp(8), dp(10), dp(8));
        LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bLp.setMargins(dp(12), 0, dp(12), dp(6));

        TextView bannerText = new TextView(this);
        bannerText.setText("Local mode · Log into each AI once to use your Free or Pro account directly. No API keys needed.");
        bannerText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        bannerText.setTextColor(onAccentContainer());
        infoBanner.addView(bannerText, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        TextView dismissBtn = new TextView(this);
        dismissBtn.setText("Got it");
        dismissBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        dismissBtn.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        dismissBtn.setTextColor(primaryBlue());
        dismissBtn.setPadding(dp(10), dp(4), dp(4), dp(4));
        dismissBtn.setOnClickListener(v -> {
            infoBanner.setVisibility(View.GONE);
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                    .edit()
                    .putBoolean(KEY_BANNER_DISMISSED, true)
                    .apply();
        });
        infoBanner.addView(dismissBtn);
        infoBanner.setVisibility(bannerDismissed ? View.GONE : View.VISIBLE);
        mainLayout.addView(infoBanner, bLp);

        // AI Chip Bar
        HorizontalScrollView chipScroll = new HorizontalScrollView(this);
        chipScroll.setHorizontalScrollBarEnabled(false);
        chipScroll.setPadding(dp(12), 0, dp(12), dp(6));
        chipBar = new LinearLayout(this);
        chipBar.setOrientation(LinearLayout.HORIZONTAL);
        chipScroll.addView(chipBar);
        mainLayout.addView(chipScroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // Scrollable Parallel Workspace Container
        workspaceScroll = new ScrollView(this);
        workspaceScroll.setFillViewport(true);
        workspaceScroll.setVerticalScrollBarEnabled(false);
        workspaceScroll.setOverScrollMode(View.OVER_SCROLL_NEVER);
        workspaceContainer = new LinearLayout(this);
        workspaceContainer.setOrientation(LinearLayout.VERTICAL);
        workspaceContainer.setPadding(dp(8), 0, dp(8), dp(4));
        workspaceScroll.addView(workspaceContainer, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        mainLayout.addView(workspaceScroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        // Floating Material 3 Bottom Command Bar
        LinearLayout bottomWrap = new LinearLayout(this);
        bottomWrap.setOrientation(LinearLayout.HORIZONTAL);
        bottomWrap.setGravity(Gravity.CENTER_VERTICAL);
        bottomWrap.setPadding(dp(12), dp(6), dp(12), dp(12));

        pillBar = new LinearLayout(this);
        pillBar.setOrientation(LinearLayout.HORIZONTAL);
        pillBar.setGravity(Gravity.CENTER_VERTICAL);
        pillBar.setBackground(roundedBg(bgCard(), 28, borderSubtle(), 1));
        pillBar.setPadding(dp(14), dp(6), dp(8), dp(6));

        promptInput = new EditText(this);
        promptInput.setHint("Message your logged-in AIs in parallel...");
        promptInput.setHintTextColor(Color.parseColor(darkMode ? "#8E918F" : "#747775"));
        promptInput.setTextColor(textPrimary());
        promptInput.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        promptInput.setBackground(null);
        promptInput.setMaxLines(4);
        promptInput.setImeOptions(EditorInfo.IME_ACTION_SEND);
        promptInput.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_SEND) {
                broadcastPromptToAll();
                return true;
            }
            return false;
        });
        pillBar.addView(promptInput, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        TextView sendBtn = new TextView(this);
        sendBtn.setText("↑");
        sendBtn.setGravity(Gravity.CENTER);
        sendBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        sendBtn.setTypeface(Typeface.DEFAULT_BOLD);
        sendBtn.setTextColor(Color.parseColor(darkMode ? "#062E6F" : "#FFFFFF"));
        sendBtn.setBackground(roundedBg(primaryBlue(), 99, 0, 0));
        LinearLayout.LayoutParams sendLp = new LinearLayout.LayoutParams(dp(40), dp(40));
        sendLp.setMarginStart(dp(8));
        sendBtn.setOnClickListener(v -> broadcastPromptToAll());
        pillBar.addView(sendBtn, sendLp);

        bottomWrap.addView(pillBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        mainLayout.addView(bottomWrap);

        rootFrame.addView(mainLayout, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(rootFrame);
    }

    private void toggleTheme() {
        darkMode = !darkMode;
        getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_DARK_MODE, darkMode)
                .apply();
        recreate();
    }

    private void showLaunchLoadingAnimation() {
        LinearLayout splash = new LinearLayout(this);
        splash.setOrientation(LinearLayout.VERTICAL);
        splash.setGravity(Gravity.CENTER);
        splash.setBackgroundColor(Color.parseColor("#060A10"));

        FrameLayout emblemFrame = new FrameLayout(this);
        NeuralOrbitView orbit = new NeuralOrbitView(this, false);
        emblemFrame.addView(orbit, new FrameLayout.LayoutParams(dp(200), dp(200), Gravity.CENTER));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.app_logo);
        emblemFrame.addView(logo, new FrameLayout.LayoutParams(dp(106), dp(106), Gravity.CENTER));

        splash.addView(emblemFrame, new LinearLayout.LayoutParams(dp(200), dp(200)));

        TextView brand = new TextView(this);
        brand.setText("Multi-AI");
        brand.setTextColor(Color.parseColor("#E3F2FD"));
        brand.setTextSize(TypedValue.COMPLEX_UNIT_SP, 25);
        brand.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bLp.topMargin = dp(10);
        splash.addView(brand, bLp);

        TextView sub = new TextView(this);
        sub.setText("Loading your local AI workspace...");
        sub.setTextColor(Color.parseColor("#7DD3FC"));
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        LinearLayout.LayoutParams sLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sLp.topMargin = dp(6);
        splash.addView(sub, sLp);

        ShimmerBarView shimmer = new ShimmerBarView(this);
        LinearLayout.LayoutParams shLp = new LinearLayout.LayoutParams(dp(160), dp(4));
        shLp.topMargin = dp(18);
        splash.addView(shimmer, shLp);

        rootFrame.addView(splash, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        orbit.startAnimation();
        shimmer.start();

        ValueAnimator breathe = ValueAnimator.ofFloat(0.94f, 1.05f, 0.94f);
        breathe.setDuration(1800);
        breathe.setRepeatCount(ValueAnimator.INFINITE);
        breathe.addUpdateListener(a -> {
            float sc = (float) a.getAnimatedValue();
            logo.setScaleX(sc);
            logo.setScaleY(sc);
        });
        breathe.start();

        new Handler(Looper.getMainLooper()).postDelayed(() -> splash.animate()
                .alpha(0f)
                .scaleX(1.04f)
                .scaleY(1.04f)
                .setDuration(380)
                .withEndAction(() -> {
                    breathe.cancel();
                    orbit.stopAnimation();
                    shimmer.stop();
                    rootFrame.removeView(splash);
                })
                .start(), 1350);
    }

    /**
     * Injects clean "app-shell" CSS to hide "Open in app" / smart app banners and web promo clutter
     * so each AI feels like a sleek native chat module inside Multi-AI.
     */
    private void injectAppShellStyle(WebView view) {
        String css = ""
                + "html, body { overscroll-behavior: none !important; overflow-x: hidden !important; }"
                + "[data-testid*='app-banner'], [class*='smart-banner'], [class*='app-download'], "
                + "[id*='smartbanner'], .open-in-app, [aria-label*='Open in app'], "
                + "[aria-label*='Get the app'], [aria-label*='Download app'] { display: none !important; }";
        String js = "(function(){"
                + "var id='__multi_ai_shell_css';"
                + "if(document.getElementById(id))return;"
                + "var s=document.createElement('style');"
                + "s.id=id;"
                + "s.textContent=" + JSONObject.quote(css) + ";"
                + "(document.head||document.documentElement).appendChild(s);"
                + "})();";
        view.evaluateJavascript(js, null);
    }

    private boolean hasSessionCookies(String url) {
        try {
            String cookies = CookieManager.getInstance().getCookie(url);
            return cookies != null && cookies.length() > 40;
        } catch (Throwable t) {
            return false;
        }
    }

    private void updatePaneStatusBadge(AIPaneItem pane) {
        if (pane.statusBadge == null) return;
        boolean signedIn = hasSessionCookies(pane.url);
        pane.statusBadge.setText(signedIn ? "Active" : "Sign in");
        pane.statusBadge.setTextColor(Color.parseColor(signedIn ? (darkMode ? "#81C995" : "#137333") : (darkMode ? "#FDE293" : "#B06000")));
        pane.statusBadge.setBackground(roundedBg(
                Color.parseColor(signedIn ? (darkMode ? "#0D3B1E" : "#E6F4EA") : (darkMode ? "#412D00" : "#FEF7E0")),
                99, 0, 0
        ));
    }

    private void updateHeaderLoadingState() {
        boolean anyLoading = false;
        for (AIPaneItem p : panes) {
            if (p.loading) {
                anyLoading = true;
                break;
            }
        }
        if (anyLoading) {
            headerSpinner.setVisibility(View.VISIBLE);
            headerSpinner.startAnimation();
        } else {
            headerSpinner.stopAnimation();
            headerSpinner.setVisibility(View.INVISIBLE);
        }
    }

    private void loadSavedOrDefaultPanes() {
        panes.clear();
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String raw = prefs.getString(KEY_PANES, null);
        if (raw == null) raw = prefs.getString("saved_panes_v1", null);
        if (raw != null) {
            try {
                JSONArray arr = new JSONArray(raw);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject o = arr.getJSONObject(i);
                    AIPaneItem item = new AIPaneItem();
                    item.id = o.optString("id", "pane-" + i);
                    item.name = o.optString("name", "AI");
                    String url = o.optString("url", "https://chatgpt.com");
                    if (url.equalsIgnoreCase("https://groq.com") || url.equalsIgnoreCase("https://groq.com/")) {
                        url = "https://console.groq.com/playground";
                    }
                    if (url.equalsIgnoreCase("https://kimi.ai") || url.equalsIgnoreCase("https://kimi.ai/")) {
                        url = "https://www.kimi.ai/en";
                    }
                    item.url = url;
                    item.accentColor = o.optInt("color", Color.parseColor("#1A73E8"));
                    item.enabled = o.optBoolean("enabled", true);
                    item.desktopMode = o.optBoolean("desktopMode", false);
                    panes.add(item);
                }
            } catch (JSONException ignored) {
            }
        }
        if (panes.isEmpty()) {
            addPaneItem("chatgpt", "ChatGPT", "https://chatgpt.com", Color.parseColor("#10A37F"));
            addPaneItem("gemini", "Gemini", "https://gemini.google.com/app", Color.parseColor("#1A73E8"));
            addPaneItem("claude", "Claude", "https://claude.ai", Color.parseColor("#D97706"));
            addPaneItem("perplexity", "Perplexity", "https://www.perplexity.ai", Color.parseColor("#007B83"));
            savePanesMetadata();
        }
    }

    private void addPaneItem(String id, String name, String url, int color) {
        AIPaneItem item = new AIPaneItem();
        item.id = id;
        item.name = name;
        item.url = url;
        item.accentColor = color;
        item.enabled = true;
        panes.add(item);
    }

    private void savePanesMetadata() {
        JSONArray arr = new JSONArray();
        for (AIPaneItem p : panes) {
            try {
                JSONObject o = new JSONObject();
                o.put("id", p.id);
                o.put("name", p.name);
                o.put("url", p.url);
                o.put("color", p.accentColor);
                o.put("enabled", p.enabled);
                o.put("desktopMode", p.desktopMode);
                arr.put(o);
            } catch (JSONException ignored) {
            }
        }
        getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putString(KEY_PANES, arr.toString())
                .apply();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebViewSettings(WebView wv, boolean desktopMode) {
        WebSettings ws = wv.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setUserAgentString(desktopMode ? DESKTOP_CHROME_UA : MOBILE_CHROME_UA);
        ws.setSupportMultipleWindows(true);
        ws.setJavaScriptCanOpenWindowsAutomatically(true);
        ws.setLoadWithOverviewMode(desktopMode);
        ws.setUseWideViewPort(desktopMode);
        ws.setSupportZoom(true);
        ws.setBuiltInZoomControls(true);
        ws.setDisplayZoomControls(false);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
        wv.setOverScrollMode(View.OVER_SCROLL_NEVER);
        wv.setVerticalScrollBarEnabled(false);
        wv.setHorizontalScrollBarEnabled(false);
        try {
            CookieManager.getInstance().setAcceptCookie(true);
            CookieManager.getInstance().setAcceptThirdPartyCookies(wv, true);
        } catch (Throwable ignored) {
        }
    }

    private void launchInstalledNativeAppIfPresent(AIPaneItem pane) {
        String pkg = NATIVE_APP_PACKAGES.get(pane.id);
        if (pkg == null) return;
        try {
            Intent launch = getPackageManager().getLaunchIntentForPackage(pkg);
            if (launch != null) {
                startActivity(launch);
            } else {
                Toast.makeText(this, "Official " + pane.name + " app not installed on device", Toast.LENGTH_SHORT).show();
            }
        } catch (Exception ignored) {
        }
    }

    private boolean isNativeAppInstalled(AIPaneItem pane) {
        String pkg = NATIVE_APP_PACKAGES.get(pane.id);
        if (pkg == null) return false;
        try {
            return getPackageManager().getLaunchIntentForPackage(pkg) != null;
        } catch (Exception e) {
            return false;
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openAuthPopupDialog(final AIPaneItem parentPane, Message resultMsg) {
        final Dialog popupDialog = new Dialog(this, android.R.style.Theme_DeviceDefault_Light_NoActionBar);
        popupDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        container.setBackgroundColor(Color.WHITE);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(bgCanvas());
        bar.setPadding(dp(14), dp(10), dp(10), dp(10));

        TextView barTitle = new TextView(this);
        barTitle.setText("Sign in to " + parentPane.name);
        barTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        barTitle.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        barTitle.setTextColor(textPrimary());
        bar.addView(barTitle, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        final WebView popupWebView = new WebView(this);
        TextView closeBtn = new TextView(this);
        closeBtn.setText("Done");
        closeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        closeBtn.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        closeBtn.setTextColor(Color.WHITE);
        closeBtn.setBackground(roundedBg(Color.parseColor("#0B57D0"), 99, 0, 0));
        closeBtn.setPadding(dp(14), dp(6), dp(14), dp(6));
        closeBtn.setOnClickListener(v -> {
            flushCookiesSafe();
            popupDialog.dismiss();
            if (parentPane.webView != null) parentPane.webView.reload();
        });
        bar.addView(closeBtn);
        container.addView(bar);

        configureWebViewSettings(popupWebView, false);
        try {
            CookieManager.getInstance().setAcceptCookie(true);
            CookieManager.getInstance().setAcceptThirdPartyCookies(popupWebView, true);
        } catch (Throwable ignored) {
        }
        popupWebView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null) {
                    String scheme = uri.getScheme();
                    if ("intent".equals(scheme) || "market".equals(scheme)) {
                        return true;
                    }
                }
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                flushCookiesSafe();
                // Auto-complete sign-in popup once OpenAI redirects back into ChatGPT
                if (url != null && "chatgpt".equals(parentPane.id)
                        && (url.startsWith("https://chatgpt.com/") || url.equals("https://chatgpt.com"))
                        && !url.contains("/auth/")
                        && !url.contains("auth.openai.com")) {
                    popupDialog.dismiss();
                    if (parentPane.webView != null) {
                        parentPane.webView.reload();
                    }
                    Toast.makeText(MainActivity.this, "ChatGPT signed in!", Toast.LENGTH_SHORT).show();
                }
            }
        });
        popupWebView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onCloseWindow(WebView window) {
                flushCookiesSafe();
                popupDialog.dismiss();
                if (parentPane.webView != null) parentPane.webView.reload();
            }
        });

        container.addView(popupWebView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        popupDialog.setContentView(container);
        popupDialog.setOnDismissListener(d -> {
            try {
                popupWebView.destroy();
            } catch (Throwable ignored) {
            }
        });
        popupDialog.show();

        WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
        transport.setWebView(popupWebView);
        resultMsg.sendToTarget();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private AIPaneItem buildPaneView(final AIPaneItem pane) {
        TextView chip = new TextView(this);
        chip.setText(pane.name);
        chip.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        chip.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        chip.setPadding(dp(14), dp(6), dp(14), dp(6));
        chip.setOnClickListener(v -> {
            int idx = panes.indexOf(pane);
            if (idx >= 0) focusedIndex = idx;
            if (gridMode) {
                gridMode = false;
                modeToggleBtn.setText("Focus");
            }
            updateLayoutVisibility();
        });
        pane.chipView = chip;

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(roundedBg(bgCard(), 20, borderSubtle(), 1));
        card.setClipToOutline(true);

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setBackgroundColor(bgCardHeader());
        header.setPadding(dp(4), dp(2), dp(6), dp(2));
        pane.headerView = header;

        CheckBox cb = new CheckBox(this);
        cb.setChecked(pane.enabled);
        cb.setOnCheckedChangeListener((buttonView, isChecked) -> {
            pane.enabled = isChecked;
            savePanesMetadata();
            updateCountBadge();
        });
        header.addView(cb);

        View dot = new View(this);
        dot.setBackground(roundedBg(pane.accentColor, 99, 0, 0));
        LinearLayout.LayoutParams dotLp = new LinearLayout.LayoutParams(dp(8), dp(8));
        dotLp.setMarginEnd(dp(5));
        header.addView(dot, dotLp);

        TextView nameTv = new TextView(this);
        nameTv.setText(pane.name);
        nameTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        nameTv.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        nameTv.setTextColor(textPrimary());
        nameTv.setSingleLine(true);
        nameTv.setEllipsize(TextUtils.TruncateAt.END);
        pane.nameView = nameTv;
        header.addView(nameTv, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        // Native session status badge ("Active" / "Sign in")
        TextView statusBadge = new TextView(this);
        statusBadge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 9);
        statusBadge.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        statusBadge.setPadding(dp(6), dp(2), dp(6), dp(2));
        LinearLayout.LayoutParams sbLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sbLp.setMarginEnd(dp(4));
        pane.statusBadge = statusBadge;
        updatePaneStatusBadge(pane);
        header.addView(statusBadge, sbLp);

        // Optional shortcut to launch installed official native AI app
        if (isNativeAppInstalled(pane)) {
            TextView appBtn = new TextView(this);
            appBtn.setText("↗");
            appBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            appBtn.setTextColor(primaryBlue());
            appBtn.setPadding(dp(5), dp(1), dp(5), dp(1));
            appBtn.setOnClickListener(v -> launchInstalledNativeAppIfPresent(pane));
            header.addView(appBtn);
        }

        // Back button for login flows
        TextView backBtn = new TextView(this);
        backBtn.setText("‹");
        backBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        backBtn.setTextColor(textSecondary());
        backBtn.setPadding(dp(5), dp(1), dp(5), dp(1));
        backBtn.setOnClickListener(v -> {
            if (pane.webView != null && pane.webView.canGoBack()) {
                pane.webView.goBack();
            }
        });
        header.addView(backBtn);

        // Desktop / Mobile toggle
        TextView uaBtn = new TextView(this);
        uaBtn.setText(pane.desktopMode ? "D" : "M");
        uaBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        uaBtn.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        uaBtn.setTextColor(pane.desktopMode ? primaryBlue() : textSecondary());
        uaBtn.setBackground(roundedBg(
                pane.desktopMode ? accentContainer() : Color.parseColor(darkMode ? "#3C4043" : "#EEF2F6"),
                6, 0, 0));
        uaBtn.setPadding(dp(5), dp(2), dp(5), dp(2));
        uaBtn.setOnClickListener(v -> {
            pane.desktopMode = !pane.desktopMode;
            uaBtn.setText(pane.desktopMode ? "D" : "M");
            uaBtn.setTextColor(pane.desktopMode ? primaryBlue() : textSecondary());
            uaBtn.setBackground(roundedBg(
                    pane.desktopMode ? accentContainer() : Color.parseColor(darkMode ? "#3C4043" : "#EEF2F6"),
                    6, 0, 0));
            if (pane.webView != null) {
                configureWebViewSettings(pane.webView, pane.desktopMode);
                pane.webView.reload();
            }
            savePanesMetadata();
        });
        header.addView(uaBtn);

        TextView reloadBtn = new TextView(this);
        reloadBtn.setText("↻");
        reloadBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        reloadBtn.setTextColor(textSecondary());
        reloadBtn.setPadding(dp(5), dp(2), dp(5), dp(2));
        reloadBtn.setOnClickListener(v -> {
            if (pane.webView != null) pane.webView.reload();
        });
        header.addView(reloadBtn);

        TextView removeBtn = new TextView(this);
        removeBtn.setText("✕");
        removeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        removeBtn.setTextColor(textSecondary());
        removeBtn.setPadding(dp(5), dp(2), dp(4), dp(2));
        removeBtn.setOnClickListener(v -> removePane(pane));
        header.addView(removeBtn);

        card.addView(header);

        ProgressBar pb = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        pb.setMax(100);
        pb.setVisibility(View.GONE);
        card.addView(pb, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(2)));
        pane.progressBar = pb;

        WebView wv = createWebViewForPane(pane, pb);
        pane.webView = wv;
        card.addView(wv, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        pane.cardView = card;
        return pane;
    }

    private WebView createWebViewForPane(final AIPaneItem pane, final ProgressBar pb) {
        WebView wv = new WebView(this);
        configureWebViewSettings(wv, pane.desktopMode);

        wv.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null) {
                    String scheme = uri.getScheme();
                    if ("intent".equals(scheme) || "market".equals(scheme)) {
                        return true;
                    }
                }
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                flushCookiesSafe();
                injectAppShellStyle(view);
                pane.loading = false;
                pb.setVisibility(View.GONE);
                updatePaneStatusBadge(pane);
                updateHeaderLoadingState();
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    ViewGroup parent = (ViewGroup) view.getParent();
                    if (parent != null) {
                        parent.removeView(view);
                        try {
                            view.destroy();
                        } catch (Throwable ignored) {
                        }
                        WebView fresh = createWebViewForPane(pane, pb);
                        pane.webView = fresh;
                        parent.addView(fresh, new LinearLayout.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
                    }
                    Toast.makeText(MainActivity.this,
                            pane.name + " reloaded to free memory", Toast.LENGTH_SHORT).show();
                    return true;
                }
                return super.onRenderProcessGone(view, detail);
            }
        });

        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress < 100) {
                    pane.loading = true;
                    pb.setVisibility(View.VISIBLE);
                    pb.setProgress(newProgress);
                } else {
                    pane.loading = false;
                    pb.setVisibility(View.GONE);
                }
                updateHeaderLoadingState();
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                if (resultMsg != null) {
                    openAuthPopupDialog(pane, resultMsg);
                    return true;
                }
                return false;
            }

            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams fileChooserParams) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = fileChooserParams.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        wv.loadUrl(pane.url);
        return wv;
    }

    private void renderAllPanes() {
        chipBar.removeAllViews();
        for (int i = 0; i < panes.size(); i++) {
            AIPaneItem pane = panes.get(i);
            if (pane.cardView == null) {
                buildPaneView(pane);
            }
            LinearLayout.LayoutParams chipLp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            chipLp.setMarginEnd(dp(8));
            if (pane.chipView.getParent() instanceof ViewGroup) {
                ((ViewGroup) pane.chipView.getParent()).removeView(pane.chipView);
            }
            chipBar.addView(pane.chipView, chipLp);
        }
        updateLayoutVisibility();
        updateCountBadge();
    }

    private void removePane(AIPaneItem pane) {
        if (panes.size() <= 1) {
            Toast.makeText(this, "Keep at least 1 AI chat", Toast.LENGTH_SHORT).show();
            return;
        }
        if (pane.webView != null) {
            ViewGroup parent = (ViewGroup) pane.webView.getParent();
            if (parent != null) parent.removeView(pane.webView);
            pane.webView.destroy();
            pane.webView = null;
        }
        panes.remove(pane);
        if (focusedIndex >= panes.size()) focusedIndex = Math.max(0, panes.size() - 1);
        savePanesMetadata();
        renderAllPanes();
    }

    private void updateCountBadge() {
        int active = 0;
        for (AIPaneItem p : panes) {
            if (p.enabled) active++;
        }
        countBadge.setText(active + " / " + panes.size() + " active");
    }

    private void detachCardFromParent(LinearLayout card) {
        if (card.getParent() instanceof ViewGroup) {
            ((ViewGroup) card.getParent()).removeView(card);
        }
    }

    private int computeGridColumns() {
        int widthDp = getResources().getConfiguration().screenWidthDp;
        if (panes.size() <= 1) return 1;
        if (widthDp >= 1100 && panes.size() >= 3) return 3;
        return 2;
    }

    private void updateLayoutVisibility() {
        try {
            AutoTransition tr = new AutoTransition();
            tr.setDuration(180);
            TransitionManager.beginDelayedTransition(workspaceContainer, tr);
        } catch (Throwable ignored) {
        }
        workspaceContainer.removeAllViews();

        if (!gridMode) {
            workspaceScroll.setFillViewport(true);
            if (focusedIndex < panes.size()) {
                AIPaneItem p = panes.get(focusedIndex);
                detachCardFromParent(p.cardView);
                p.cardView.setVisibility(View.VISIBLE);
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
                lp.setMargins(dp(4), dp(4), dp(4), dp(4));
                workspaceContainer.addView(p.cardView, lp);
            }
        } else {
            int cols = computeGridColumns();
            int maxRowsVisible = 2;
            boolean scrollableRows = Math.ceil(panes.size() / (double) cols) > maxRowsVisible;
            workspaceScroll.setFillViewport(!scrollableRows);
            LinearLayout currentRow = null;
            for (int i = 0; i < panes.size(); i++) {
                if (i % cols == 0) {
                    currentRow = new LinearLayout(this);
                    currentRow.setOrientation(LinearLayout.HORIZONTAL);
                    LinearLayout.LayoutParams rowLp = scrollableRows
                            ? new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(340))
                            : new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
                    workspaceContainer.addView(currentRow, rowLp);
                }
                AIPaneItem p = panes.get(i);
                detachCardFromParent(p.cardView);
                p.cardView.setVisibility(View.VISIBLE);
                LinearLayout.LayoutParams cellLp = new LinearLayout.LayoutParams(
                        0, ViewGroup.LayoutParams.MATCH_PARENT, 1f);
                cellLp.setMargins(dp(4), dp(4), dp(4), dp(4));
                if (currentRow != null) {
                    currentRow.addView(p.cardView, cellLp);
                }
            }
        }

        for (int i = 0; i < panes.size(); i++) {
            AIPaneItem p = panes.get(i);
            boolean chipActive = (!gridMode && i == focusedIndex);
            p.chipView.setBackground(roundedBg(
                    chipActive ? accentContainer() : bgCard(),
                    99,
                    chipActive ? 0 : borderSubtle(),
                    chipActive ? 0 : 1
            ));
            p.chipView.setTextColor(chipActive ? onAccentContainer() : textSecondary());
        }
    }

    private void broadcastPromptToAll() {
        String text = promptInput.getText().toString().trim();
        if (text.isEmpty()) return;

        List<AIPaneItem> targets = new ArrayList<>();
        for (AIPaneItem p : panes) {
            if (p.enabled && p.webView != null) {
                targets.add(p);
            }
        }

        if (targets.isEmpty()) {
            Toast.makeText(this, "Enable at least 1 AI chat", Toast.LENGTH_SHORT).show();
            return;
        }

        String jsonText = JSONObject.quote(text);
        String js = "(function(){"
                + "var prompt=" + jsonText + ";"
                + "function isVisible(el){"
                + "  if(!el)return false;"
                + "  var r=el.getBoundingClientRect();"
                + "  return r.width>0&&r.height>0;"
                + "}"
                + "function pickInput(){"
                + "  var selectors=["
                + "    '#prompt-textarea',"
                + "    '#ask-input',"
                + "    '#chat-input',"
                + "    '#userInput',"
                + "    'rich-textarea .ql-editor[contenteditable=\"true\"]',"
                + "    '.ql-editor[contenteditable=\"true\"]',"
                + "    'div.ProseMirror[contenteditable=\"true\"]',"
                + "    'div[data-lexical-editor=\"true\"]',"
                + "    'textarea[placeholder]',"
                + "    'textarea',"
                + "    'div[contenteditable=\"true\"][role=\"textbox\"]',"
                + "    'div[contenteditable=\"true\"]'"
                + "  ];"
                + "  for(var i=0;i<selectors.length;i++){"
                + "    var list=document.querySelectorAll(selectors[i]);"
                + "    for(var j=0;j<list.length;j++){"
                + "      if(isVisible(list[j]))return list[j];"
                + "    }"
                + "  }"
                + "  return null;"
                + "}"
                + "function setVal(el,val){"
                + "  el.focus();"
                + "  if(el.tagName==='TEXTAREA'||el.tagName==='INPUT'){"
                + "    var proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;"
                + "    var desc=Object.getOwnPropertyDescriptor(proto,'value');"
                + "    if(desc&&desc.set){desc.set.call(el,val);}else{el.value=val;}"
                + "    el.dispatchEvent(new Event('input',{bubbles:true}));"
                + "    el.dispatchEvent(new Event('change',{bubbles:true}));"
                + "    return true;"
                + "  }"
                + "  try{"
                + "    var sel=window.getSelection();"
                + "    var range=document.createRange();"
                + "    range.selectNodeContents(el);"
                + "    sel.removeAllRanges();"
                + "    sel.addRange(range);"
                + "    if(document.execCommand('insertText',false,val)){"
                + "      el.dispatchEvent(new InputEvent('input',{bubbles:true,data:val,inputType:'insertText'}));"
                + "      return true;"
                + "    }"
                + "  }catch(e){}"
                + "  el.textContent=val;"
                + "  el.dispatchEvent(new InputEvent('input',{bubbles:true,data:val,inputType:'insertText'}));"
                + "  return true;"
                + "}"
                + "function clickSend(){"
                + "  var btns=["
                + "    'button[data-testid=\"send-button\"]',"
                + "    'button[data-testid=\"composer-send-button\"]',"
                + "    'button[aria-label=\"Send prompt\"]',"
                + "    'button[aria-label=\"Send message\"]',"
                + "    'button[aria-label*=\"Send\"]',"
                + "    'button[aria-label*=\"Submit\"]',"
                + "    'button.send-button',"
                + "    'button[type=\"submit\"]',"
                + "    'div[role=\"button\"][aria-disabled=\"false\"]:not([aria-label*=\"Attach\"]):not([aria-label*=\"Voice\"])'"
                + "  ];"
                + "  for(var i=0;i<btns.length;i++){"
                + "    var nodes=document.querySelectorAll(btns[i]);"
                + "    for(var j=nodes.length-1;j>=0;j--){"
                + "      var b=nodes[j];"
                + "      if(isVisible(b)&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'){"
                + "        b.click();return true;"
                + "      }"
                + "    }"
                + "  }"
                + "  return false;"
                + "}"
                + "var el=pickInput();"
                + "if(!el)return 'no-input';"
                + "setVal(el,prompt);"
                + "setTimeout(function(){"
                + "  if(!clickSend()){"
                + "    el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true}));"
                + "    el.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true}));"
                + "  }"
                + "},220);"
                + "return 'ok';"
                + "})();";

        final AtomicInteger remaining = new AtomicInteger(targets.size());
        final List<String> failedNames = Collections.synchronizedList(new ArrayList<>());

        headerSpinner.setVisibility(View.VISIBLE);
        headerSpinner.startAnimation();
        new Handler(Looper.getMainLooper()).postDelayed(this::updateHeaderLoadingState, 2200);

        for (final AIPaneItem p : targets) {
            p.webView.evaluateJavascript(js, value -> {
                if (value == null || !value.contains("ok")) {
                    failedNames.add(p.name);
                }
                if (remaining.decrementAndGet() == 0) {
                    int okCount = targets.size() - failedNames.size();
                    String msg = failedNames.isEmpty()
                            ? "Sent to " + okCount + " AIs"
                            : "Sent to " + okCount + "/" + targets.size()
                                    + " · Log in / open chat: " + TextUtils.join(", ", failedNames);
                    Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show();
                }
            });
        }

        promptInput.setText("");
        InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
        if (imm != null) {
            imm.hideSoftInputFromWindow(promptInput.getWindowToken(), 0);
        }
    }

    private AIPaneItem findPaneByIdOrUrl(DirectoryEntry entry) {
        for (AIPaneItem p : panes) {
            if (p.id.equals(entry.id) || p.url.equalsIgnoreCase(entry.url)) {
                return p;
            }
        }
        return null;
    }

    private void showAIDirectoryDialog() {
        LinearLayout dialogRoot = new LinearLayout(this);
        dialogRoot.setOrientation(LinearLayout.VERTICAL);
        dialogRoot.setBackgroundColor(Color.parseColor("#F8FAFD"));
        dialogRoot.setPadding(dp(16), dp(14), dp(16), dp(12));

        TextView hintTv = new TextView(this);
        hintTv.setText("Add any AI, tap its card to log into your Free or Pro account, and send one prompt to all of them at once.");
        hintTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        hintTv.setTextColor(Color.parseColor("#444746"));
        LinearLayout.LayoutParams hLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hLp.bottomMargin = dp(10);
        dialogRoot.addView(hintTv, hLp);

        EditText searchEt = new EditText(this);
        searchEt.setHint("Search AIs (Groq, DeepSeek, Grok, OpenRouter...)");
        searchEt.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        searchEt.setBackground(roundedBg(Color.WHITE, 14, Color.parseColor("#C4C7C5"), 1));
        searchEt.setPadding(dp(12), dp(10), dp(12), dp(10));
        dialogRoot.addView(searchEt);

        ScrollView listScroll = new ScrollView(this);
        LinearLayout.LayoutParams scrollLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(280));
        scrollLp.topMargin = dp(10);

        LinearLayout listContainer = new LinearLayout(this);
        listContainer.setOrientation(LinearLayout.VERTICAL);
        listScroll.addView(listContainer);
        dialogRoot.addView(listScroll, scrollLp);

        Runnable[] refreshList = new Runnable[1];
        refreshList[0] = () -> {
            String q = searchEt.getText().toString().trim().toLowerCase(Locale.ROOT);
            listContainer.removeAllViews();

            for (DirectoryEntry entry : AI_DIRECTORY) {
                if (!q.isEmpty()
                        && !entry.name.toLowerCase(Locale.ROOT).contains(q)
                        && !entry.subtitle.toLowerCase(Locale.ROOT).contains(q)
                        && !entry.url.toLowerCase(Locale.ROOT).contains(q)) {
                    continue;
                }

                LinearLayout row = new LinearLayout(this);
                row.setOrientation(LinearLayout.HORIZONTAL);
                row.setGravity(Gravity.CENTER_VERTICAL);
                row.setBackground(roundedBg(Color.WHITE, 14, Color.parseColor("#E1E3E1"), 1));
                row.setPadding(dp(12), dp(10), dp(12), dp(10));
                LinearLayout.LayoutParams rLp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                rLp.bottomMargin = dp(6);

                View dot = new View(this);
                dot.setBackground(roundedBg(entry.accentColor, 99, 0, 0));
                LinearLayout.LayoutParams dLp = new LinearLayout.LayoutParams(dp(10), dp(10));
                dLp.setMarginEnd(dp(10));
                row.addView(dot, dLp);

                LinearLayout textCol = new LinearLayout(this);
                textCol.setOrientation(LinearLayout.VERTICAL);
                TextView nameTv = new TextView(this);
                nameTv.setText(entry.name);
                nameTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
                nameTv.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
                nameTv.setTextColor(Color.parseColor("#1F1F1F"));
                textCol.addView(nameTv);

                TextView subTv = new TextView(this);
                subTv.setText(entry.subtitle);
                subTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
                subTv.setTextColor(Color.parseColor("#444746"));
                textCol.addView(subTv);
                row.addView(textCol, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

                AIPaneItem existing = findPaneByIdOrUrl(entry);
                TextView actionBtn = new TextView(this);
                actionBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
                actionBtn.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
                actionBtn.setPadding(dp(12), dp(6), dp(12), dp(6));

                if (existing != null) {
                    actionBtn.setText("Remove");
                    actionBtn.setTextColor(Color.parseColor("#8C1D18"));
                    actionBtn.setBackground(roundedBg(Color.parseColor("#FCE8E6"), 99, 0, 0));
                    actionBtn.setOnClickListener(v -> {
                        removePane(existing);
                        refreshList[0].run();
                    });
                } else {
                    actionBtn.setText("+ Add");
                    actionBtn.setTextColor(Color.parseColor("#041E49"));
                    actionBtn.setBackground(roundedBg(Color.parseColor("#D3E3FD"), 99, 0, 0));
                    actionBtn.setOnClickListener(v -> {
                        addPaneItem(entry.id, entry.name, entry.url, entry.accentColor);
                        savePanesMetadata();
                        renderAllPanes();
                        refreshList[0].run();
                        Toast.makeText(this, "Added " + entry.name + " — log in to start", Toast.LENGTH_SHORT).show();
                    });
                }
                row.addView(actionBtn);
                listContainer.addView(row, rLp);
            }
        };

        searchEt.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {
                refreshList[0].run();
            }
            @Override public void afterTextChanged(Editable s) {}
        });
        refreshList[0].run();

        TextView customLabel = new TextView(this);
        customLabel.setText("Or add any custom AI:");
        customLabel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        customLabel.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        customLabel.setTextColor(Color.parseColor("#444746"));
        LinearLayout.LayoutParams clLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        clLp.topMargin = dp(10);
        clLp.bottomMargin = dp(4);
        dialogRoot.addView(customLabel, clLp);

        LinearLayout customRow = new LinearLayout(this);
        customRow.setOrientation(LinearLayout.HORIZONTAL);
        customRow.setGravity(Gravity.CENTER_VERTICAL);

        EditText customNameEt = new EditText(this);
        customNameEt.setHint("Name");
        customNameEt.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        customNameEt.setBackground(roundedBg(Color.WHITE, 12, Color.parseColor("#C4C7C5"), 1));
        customNameEt.setPadding(dp(10), dp(8), dp(10), dp(8));
        customRow.addView(customNameEt, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        EditText customUrlEt = new EditText(this);
        customUrlEt.setHint("https://...");
        customUrlEt.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        customUrlEt.setBackground(roundedBg(Color.WHITE, 12, Color.parseColor("#C4C7C5"), 1));
        customUrlEt.setPadding(dp(10), dp(8), dp(10), dp(8));
        LinearLayout.LayoutParams uLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1.5f);
        uLp.setMarginStart(dp(6));
        customRow.addView(customUrlEt, uLp);

        TextView customAddBtn = new TextView(this);
        customAddBtn.setText("Add");
        customAddBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        customAddBtn.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        customAddBtn.setTextColor(Color.WHITE);
        customAddBtn.setBackground(roundedBg(Color.parseColor("#0B57D0"), 99, 0, 0));
        customAddBtn.setPadding(dp(12), dp(8), dp(12), dp(8));
        LinearLayout.LayoutParams caLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        caLp.setMarginStart(dp(6));
        customAddBtn.setOnClickListener(v -> {
            String name = customNameEt.getText().toString().trim();
            String url = customUrlEt.getText().toString().trim();
            if (name.isEmpty() || !url.startsWith("http")) {
                Toast.makeText(this, "Enter a name and https:// URL", Toast.LENGTH_SHORT).show();
                return;
            }
            addPaneItem("custom-" + System.currentTimeMillis(), name, url, Color.parseColor("#9334E6"));
            savePanesMetadata();
            renderAllPanes();
            customNameEt.setText("");
            customUrlEt.setText("");
            Toast.makeText(this, "Added " + name, Toast.LENGTH_SHORT).show();
        });
        customRow.addView(customAddBtn, caLp);

        dialogRoot.addView(customRow);

        new AlertDialog.Builder(this)
                .setTitle("AI Directory & Accounts")
                .setView(dialogRoot)
                .setPositiveButton("Done", null)
                .show();
    }

    @Override
    public void onBackPressed() {
        if (!gridMode && focusedIndex < panes.size()) {
            WebView wv = panes.get(focusedIndex).webView;
            if (wv != null && wv.canGoBack()) {
                wv.goBack();
                return;
            }
        }
        super.onBackPressed();
    }
}
