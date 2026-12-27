package cc.yotellevo.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.widget.RemoteViews;
import org.json.JSONObject;
import java.util.concurrent.Executors;

public class NextDepartureWidgetProvider extends AppWidgetProvider {
    private static final String DATA_URL =
            WidgetHttpHelper.BASE_URL + "/api/pwa/widgets/proxima-salida?mode=data";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateWidget(context, manager, appWidgetId);
        }
    }

    private void updateWidget(Context context, AppWidgetManager manager, int appWidgetId) {
        final PendingResult pendingResult = goAsync();
        Executors.newSingleThreadExecutor().execute(() -> {
            JSONObject data = WidgetHttpHelper.fetchJson(DATA_URL);
            new Handler(Looper.getMainLooper()).post(() -> {
                try {
                    RemoteViews views = new RemoteViews(
                            context.getPackageName(),
                            R.layout.widget_next_departure
                    );
                    if (data != null) {
                        String destination = data.optString("destination", "Próximas salidas");
                        int daysLeft = data.optInt("daysLeft", 0);
                        String price = data.optString("price", "Consultá cuotas");
                        String actionUrl = data.optString("actionUrl", "/tours");

                        views.setTextViewText(R.id.tv_destination, destination);
                        views.setTextViewText(
                                R.id.tv_countdown,
                                daysLeft > 0 ? "Faltan " + daysLeft + " días" : "¡Sale muy pronto!"
                        );
                        views.setTextViewText(R.id.tv_price, "Desde " + price);
                        views.setOnClickPendingIntent(
                                R.id.widget_root,
                                WidgetHttpHelper.createOpenAppIntent(context, actionUrl, 100 + appWidgetId)
                        );
                    } else {
                        views.setOnClickPendingIntent(
                                R.id.widget_root,
                                WidgetHttpHelper.createOpenAppIntent(context, "/tours", 100 + appWidgetId)
                        );
                    }
                    manager.updateAppWidget(appWidgetId, views);
                } finally {
                    pendingResult.finish();
                }
            });
        });
    }
}
