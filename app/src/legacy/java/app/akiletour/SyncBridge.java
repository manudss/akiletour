package app.akiletour;

import android.content.Context;

/** Version sans Firebase pour le build historique (sans Gradle) : aucune synchro, aucune connexion.
    Même surface que le pont réel pour que la coque compile ; chaque appel répond « non disponible ». */
public class SyncBridge {
    public interface Emetteur { void envoyer(String js); }

    public SyncBridge(Context c) { }

    public void setEmetteur(Emetteur e) { }

    public String etat() { return "{\"initialise\":false}"; }

    public String activer(String configJson) { return "{\"ok\":false,\"raison\":\"version sans synchro\"}"; }

    public boolean desactiver() { return true; }

    public void appel(String cb, String action, String paramsJson) { }
}
