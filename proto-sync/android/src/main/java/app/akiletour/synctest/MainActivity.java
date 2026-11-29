package app.akiletour.synctest;

import android.app.Activity;
import android.os.Bundle;
import android.util.Log;

/** Application de test jetable : lance le même essai REST que sur le bureau, sur Android, contre l'émulateur Firebase de l'hôte (10.0.2.2). */
public class MainActivity extends Activity {
    private static boolean lance = false;
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        synchronized (MainActivity.class) { if (lance) return; lance = true; } // une seule exécution même si l'activité est recréée
        new Thread(() -> {
            try {
                boolean ok = EssaiJava.run("http://10.0.2.2:19099", "http://10.0.2.2:18080");
                Log.i("AKISYNC", ok ? "ESSAI ANDROID OK" : "ESSAI ANDROID : ECHEC");
            } catch (Throwable t) { Log.e("AKISYNC", "ESSAI ANDROID : EXCEPTION " + t); }
        }).start();
    }
}
