package app.akiletour;

import android.content.Context;
import android.webkit.JavascriptInterface;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import java.util.List;
import org.json.JSONObject;

/** Pont de synchro optionnelle. Rien n'est initialisé tant que l'utilisateur n'a pas activé la synchro :
    le fournisseur d'initialisation automatique de Firebase est retiré du manifeste, FirebaseApp n'existe pas avant activer(). */
public class SyncBridge {
    static final String NOM = "akiletour-sync";
    private final Context ctx;

    public SyncBridge(Context c) { ctx = c.getApplicationContext(); }

    private FirebaseApp app() {
        List<FirebaseApp> l = FirebaseApp.getApps(ctx);
        for (FirebaseApp a : l) if (NOM.equals(a.getName())) return a;
        return null;
    }

    /** État : {"initialise":false} tant que la synchro n'est pas activée. */
    @JavascriptInterface
    public String etat() {
        try {
            JSONObject o = new JSONObject();
            o.put("initialise", app() != null);
            o.put("apps", FirebaseApp.getApps(ctx).size());
            return o.toString();
        } catch (Exception e) { return "{\"initialise\":false,\"erreur\":true}"; }
    }

    /** Active la synchro avec la configuration saisie ou importée par l'administrateur : {"apiKey","appId","projectId"}. */
    @JavascriptInterface
    public synchronized String activer(String configJson) {
        try {
            JSONObject c = new JSONObject(configJson);
            String k = c.optString("apiKey"), a = c.optString("appId"), p = c.optString("projectId");
            if (k.isEmpty() || a.isEmpty() || p.isEmpty()) return "{\"ok\":false,\"raison\":\"configuration incomplète\"}";
            if (app() == null) {
                FirebaseOptions o = new FirebaseOptions.Builder().setApiKey(k).setApplicationId(a).setProjectId(p).build();
                FirebaseApp.initializeApp(ctx, o, NOM);
            }
            return "{\"ok\":true}";
        } catch (Exception e) { return "{\"ok\":false,\"raison\":\"configuration illisible\"}"; }
    }

    /** Coupe la synchro : l'application Firebase est supprimée, les données locales ne sont pas touchées. */
    @JavascriptInterface
    public synchronized boolean desactiver() {
        FirebaseApp a = app();
        if (a != null) a.delete();
        return app() == null;
    }
}
