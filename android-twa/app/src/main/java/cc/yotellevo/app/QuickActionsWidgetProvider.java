package cc.yotellevo.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

public class QuickActionsWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(
                    context.getPackageName(),
                    R.layout.widget_quick_actions
            );
            views.setOnClickPendingIntent(
                    R.id.btn_qa_tours,
                    WidgetHttpHelper.createOpenAppIntent(context, "/tours", 300 + appWidgetId)
            );
            views.setOnClickPendingIntent(
                    R.id.btn_qa_trips,
                    WidgetHttpHelper.createOpenAppIntent(context, "/profile/my-trips", 400 + appWidgetId)
            );
            views.setOnClickPendingIntent(
                    R.id.btn_qa_flyers,
                    WidgetHttpHelper.createOpenAppIntent(context, "/flyers", 500 + appWidgetId)
            );
            views.setOnClickPendingIntent(
                    R.id.btn_qa_home,
                    WidgetHttpHelper.createOpenAppIntent(context, "/?source=twa", 600 + appWidgetId)
            );
            manager.updateAppWidget(appWidgetId, views);
        }
    }
}
