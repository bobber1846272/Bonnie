package nl.bonnie.kassa;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Bonnie op Android. De kassa zelf zit in de app (assets/www) en draait in een WebView.
 * Dit scherm regelt wat een WebView niet uit zichzelf kan: printen, bestanden opslaan en
 * kiezen, de terugknop, en het scherm aan laten staan.
 */
public class MainActivity extends Activity {
  /** Dit adres is door Android gereserveerd voor bestanden in de app; het gaat nooit het internet op. */
  static final String HOST = "appassets.androidplatform.net";
  static final String START = "https://" + HOST + "/index.html";
  private static final int KIES = 1, BEWAAR = 2;

  private FrameLayout root;
  private WebView web;
  private WebView printWeb;
  private ValueCallback<Uri[]> kiezer;
  private byte[] teBewaren;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    root = new FrameLayout(this);
    setContentView(root);
    startWeb();
  }

  private void startWeb() {
    web = new WebView(this);
    web.setBackgroundColor(0xffff5a36);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setTextZoom(100);
    s.setMediaPlaybackRequiresUserGesture(false);
    web.setWebViewClient(new Client());
    web.setWebChromeClient(new Chrome());
    web.addJavascriptInterface(new Brug(), "BonnieApp");
    root.addView(web, new FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    web.requestFocus();
    web.loadUrl(START);
  }

  /** Terug sluit eerst een open venster in Bonnie; anders gaat de app naar de achtergrond. */
  @Override
  public void onBackPressed() {
    web.evaluateJavascript(
        "(function(){var d=[].slice.call(document.querySelectorAll('dialog[open]')).pop();"
            + "if(!d)return false;"
            + "if(d.dispatchEvent(new Event('cancel',{cancelable:true})))d.close();return true})()",
        new ValueCallback<String>() {
          @Override
          public void onReceiveValue(String dicht) {
            if (!"true".equals(dicht)) moveTaskToBack(true);
          }
        });
  }

  @Override
  protected void onActivityResult(int code, int result, Intent data) {
    Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
    if (code == KIES && kiezer != null) {
      kiezer.onReceiveValue(uri == null ? null : new Uri[] {uri});
      kiezer = null;
    } else if (code == BEWAAR) {
      byte[] b = teBewaren;
      teBewaren = null;
      if (uri == null || b == null) return;
      try (OutputStream out = getContentResolver().openOutputStream(uri)) {
        out.write(b);
        meld("Opgeslagen");
      } catch (IOException | RuntimeException e) {
        meld("Opslaan lukt niet");
      }
    } else {
      super.onActivityResult(code, result, data);
    }
  }

  @Override
  protected void onDestroy() {
    if (web != null) web.destroy();
    if (printWeb != null) printWeb.destroy();
    super.onDestroy();
  }

  private void meld(String tekst) {
    Toast.makeText(this, tekst, Toast.LENGTH_SHORT).show();
  }

  private static String soort(String pad) {
    if (pad.endsWith(".html")) return "text/html";
    if (pad.endsWith(".js")) return "text/javascript";
    if (pad.endsWith(".svg")) return "image/svg+xml";
    if (pad.endsWith(".png")) return "image/png";
    if (pad.endsWith(".webmanifest")) return "application/manifest+json";
    if (pad.endsWith(".csv")) return "text/csv";
    if (pad.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    return "application/octet-stream";
  }

  private class Client extends WebViewClient {
    @Override
    public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
      Uri u = r.getUrl();
      if (!HOST.equals(u.getHost())) return null;
      String pad = u.getPath() == null || u.getPath().equals("/") ? "/index.html" : u.getPath();
      Map<String, String> kop = new HashMap<>();
      kop.put("Cache-Control", "no-cache");
      try {
        InputStream in = getAssets().open("www" + pad);
        String t = soort(pad);
        boolean tekst = t.startsWith("text/") || t.contains("svg") || t.contains("json");
        return new WebResourceResponse(t, tekst ? "utf-8" : null, 200, "OK", kop, in);
      } catch (IOException e) {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", kop,
            new ByteArrayInputStream(new byte[0]));
      }
    }

    /** Alleen Bonnie zelf opent hier; andere links gaan naar de browser of mail-app. */
    @Override
    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
      Uri u = r.getUrl();
      if (HOST.equals(u.getHost())) return false;
      String s = u.getScheme();
      if ("https".equals(s) || "http".equals(s) || "mailto".equals(s) || "tel".equals(s)) {
        try {
          startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (ActivityNotFoundException e) {
          meld("Geen app gevonden om dit te openen");
        }
      }
      return true;
    }

    /** Android kan de WebView afsluiten bij weinig geheugen; begin dan opnieuw in plaats van te crashen. */
    @Override
    public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
      root.removeView(v);
      v.destroy();
      startWeb();
      return true;
    }
  }

  private class Chrome extends WebChromeClient {
    @Override
    public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
      if (kiezer != null) kiezer.onReceiveValue(null);
      kiezer = cb;
      String[] a = p.getAcceptTypes();
      // Bij extensies zoals .xlsx laten we alles zien, want Android filtert alleen op bestandssoort.
      String t = a != null && a.length == 1 && a[0].contains("/") ? a[0] : "*/*";
      Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(t);
      try {
        startActivityForResult(i, KIES);
      } catch (ActivityNotFoundException e) {
        kiezer = null;
        meld("Geen app gevonden om een bestand te kiezen");
        return false;
      }
      return true;
    }
  }

  /** Wat Bonnie vanuit de pagina kan aanroepen als window.BonnieApp. */
  private class Brug {
    @JavascriptInterface
    public void print(final String html, final String naam) {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          if (printWeb != null) printWeb.destroy();
          printWeb = new WebView(MainActivity.this);
          printWeb.setWebViewClient(new WebViewClient() {
            private boolean klaar;

            @Override
            public void onPageFinished(WebView v, String url) {
              if (klaar) return;
              klaar = true;
              PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
              if (pm == null) {
                meld("Printen kan niet op dit apparaat");
                return;
              }
              pm.print(naam, v.createPrintDocumentAdapter(naam), new PrintAttributes.Builder().build());
            }
          });
          printWeb.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
        }
      });
    }

    @JavascriptInterface
    public void save(final String naam, String base64) {
      final byte[] b = Base64.decode(base64, Base64.DEFAULT);
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          teBewaren = b;
          Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT)
              .addCategory(Intent.CATEGORY_OPENABLE)
              .setType(soort(naam))
              .putExtra(Intent.EXTRA_TITLE, naam);
          try {
            startActivityForResult(i, BEWAAR);
          } catch (ActivityNotFoundException e) {
            teBewaren = null;
            meld("Opslaan kan niet op dit apparaat");
          }
        }
      });
    }

    /** Kassa, keuken en bar blijven aan; een obertelefoon mag gewoon op slot om de batterij te sparen. */
    @JavascriptInterface
    public void keepOn(final boolean aan) {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          if (aan) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
          else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
      });
    }
  }
}
