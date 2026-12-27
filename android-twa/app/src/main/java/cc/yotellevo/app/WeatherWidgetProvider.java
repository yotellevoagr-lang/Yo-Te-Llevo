package cc.yotellevo.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.widget.RemoteViews;
import org.json.JSONObject;
import java.util.concurrent.Executors;

public class WeatherWidgetProvider extends AppWidgetProvider {
    private static final String DATA_URL =
            WidgetHttpHelper.BASE_URL + "/api/pwa/widgets/clima-destino?mode=data";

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
                            R.layout.widget_weather
                    );
                    if (data != null) {
                        String destination = data.optString("destination", "Destino");
                        String temp = data.optString("weatherTemp", "--°C");
                        String condition = data.optString("weatherCondition", "Clima en vivo");
                        String tip = data.optString("valiTip", "Tocá para ver detalles con Vali.");

                        views.setTextViewText(R.id.tv_weather_city, destination);
                        views.setTextViewText(R.id.tv_weather_temp, temp);
                        views.setTextViewText(R.id.tv_weather_condition, condition);
                        views.setTextViewText(R.id.tv_weather_tip, tip);
                    }
                    views.setOnClickPendingIntent(
                            R.id.widget_weather_root,
                            WidgetHttpHelper.createOpenAppIntent(context, "/?source=twa", 200 + appWidgetId)
                    );
                    manager.updateAppWidget(appWidgetId, views);
                } finally {
                    pendingResult.finish();
                }
            });
        });
    }
}
