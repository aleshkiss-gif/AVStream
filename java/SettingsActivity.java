package ru.aleshkiss.avstream;

import android.app.Activity;
import android.content.Intent;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.*;
import android.widget.*;
import java.io.File;
import java.text.SimpleDateFormat;
import java.util.*;

public final class SettingsActivity extends Activity {
    private static final String[] PLAYERS = {"ViMu","Встроенный","Выбор Android"};
    private static final int[] SIZES = {224,1024,2048,4096,6144,8192,10240,12288};
    private static final int WHITE=0xfff8f6ee, SOFT=0xffb3bfd4, GOLD=0xffffc466,
      MINT=0xff8adbc4, NAVY=0xff131621, INK=0xff1c2537, RIM=0xff39455c;
    enum Page { ROOT, PLAYER, SIZE, UPDATE, DIAG, RESTART, INSTALL, MODE, STATS }
    private static final String[] MODES={"Быстрый","Сбалансированный","Стабильный"};
    private static final String[] KEYS={"fast","balanced","stable"};
    private static int modeIndex(String key){
        int n=Arrays.asList(KEYS).indexOf(key);
        return n<0?1:n;
    }
    private Page page = Page.ROOT;
    private LinearLayout rows;
    private TextView copy, note, footer;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private int generation, restoreFocus;
    private float scale;
    private Thread transfer;
    private boolean installing, waitingPermission, restarting;
    private ReleaseClient.Release selected;

    public static void open(Activity a) { a.startActivity(new Intent(a,SettingsActivity.class)); }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        DisplayMetrics dm=getResources().getDisplayMetrics();
        scale=Math.min(dm.widthPixels/1920f,dm.heightPixels/1080f);
        root(0);
    }
    private boolean valid(int id) { return id==generation && !isDestroyed() && !isFinishing(); }
    @Override public void onDestroy() {
        generation++;
        if (transfer!=null) transfer.interrupt();
        super.onDestroy();
    }
    @Override public void onBackPressed() {
        if (page==Page.ROOT) { finish(); return; }
        if (page==Page.INSTALL) {
            if (transfer!=null) { transfer.interrupt(); transfer=null; }
            updates(false); return;
        }
        if (page==Page.RESTART) { diagnosis(""); return; }
        if (page==Page.STATS) { diagnosis(""); return; }
        root(restoreFocus);
    }
    private int px(float v) { return Math.round(v*scale); }
    private LinearLayout box(boolean vertical) {
        LinearLayout l=new LinearLayout(this);
        l.setOrientation(vertical?LinearLayout.VERTICAL:LinearLayout.HORIZONTAL);
        l.setGravity(Gravity.CENTER_VERTICAL);
        return l;
    }
    private TextView label(String t,int size,int color,boolean bold) {
        TextView v=new TextView(this);
        v.setText(t);
        v.setTextColor(color);
        v.setTextSize(TypedValue.COMPLEX_UNIT_PX,size*scale);
        v.setTypeface(Typeface.create(bold?"sans-serif-medium":"sans-serif",Typeface.NORMAL));
        v.setGravity(Gravity.CENTER_VERTICAL);
        v.setIncludeFontPadding(false);
        v.setLineSpacing(px(4),1);
        v.setEllipsize(TextUtils.TruncateAt.END);
        return v;
    }
    private void section(Page target,String title,String description) {
        generation++;
        page=target;
        LinearLayout layout=box(false);
        layout.setBackgroundResource(0x7f010003);
        layout.setGravity(Gravity.CENTER);
        LinearLayout side=box(true);
        layout.addView(side,px(634),px(828));
        LinearLayout brand=box(false);
        brand.addView(label("AV",41,WHITE,true));
        brand.addView(label("Stream",41,GOLD,true));
        side.addView(brand,-1,px(76));
        TextView heading=label(title,64,WHITE,true);
        heading.setPadding(0,px(16),0,px(18));
        side.addView(heading,-1,-2);
        copy=label(description,31,SOFT,false);
        copy.setMaxLines(9);
        copy.setPadding(0,0,px(48),0);
        side.addView(copy,-1,-2);
        note=label("",29,MINT,true);
        note.setMaxLines(4);
        note.setPadding(0,px(28),px(32),0);
        side.addView(note,-1,-2);
        footer=label("",25,SOFT,false);
        footer.setMaxLines(3);
        footer.setPadding(0,px(16),px(40),0);
        side.addView(footer,-1,-2);
        rows=box(true);
        layout.addView(rows,px(902),px(904));
        setContentView(layout);
    }
    private int height=100;
    private void row(String name,String value,Runnable action) {
        LinearLayout item=box(false);
        item.setFocusable(true);
        item.setClickable(true);
        item.setPadding(px(36),0,px(32),0);
        TextView title=label(name,34,WHITE,true), val=label(value,30,MINT,true);
        title.setSingleLine(true); val.setSingleLine(true);
        title.setEllipsize(TextUtils.TruncateAt.END);
        item.addView(title,new LinearLayout.LayoutParams(0,-1,1));
        item.addView(val,-2,-1);
        item.setOnClickListener(v -> action.run());
        item.setOnFocusChangeListener((v,focus) -> {
            GradientDrawable bg = new GradientDrawable();
            bg.setCornerRadius(px(29));
            bg.setStroke(Math.max(px(2),1),focus?0xffffdc9c:RIM);
            bg.setColor(focus?GOLD:INK);
            v.setBackground(bg);
            title.setTextColor(focus?NAVY:WHITE);
            val.setTextColor(focus?NAVY:MINT);
            v.animate().scaleX(focus?1.022f:1f).scaleY(focus?1.022f:1f).setDuration(125).start();
        });
        item.getOnFocusChangeListener().onFocusChange(item,false);
        LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(-1,px(height));
        params.setMargins(px(18),px(7),px(18),px(7));
        rows.addView(item,params);
    }
    private void focus(int i) {
        rows.getChildAt(Math.max(0,Math.min(i,rows.getChildCount()-1))).requestFocus();
    }
    private void back(){ row("Назад","‹",this::onBackPressed); }
    private String read(String key) { return MainActivity.read(this,key); }
    private boolean save(String key,String value) {
        if(MainActivity.write(this,key,value)) return true;
        note.setText("Не удалось сохранить настройку");
        return false;
    }
    private int sizeIndex() {
        String value=read("udp.request").split(" ",2)[0];
        for(int i=0;i<SIZES.length;i++) if(value.equals(String.valueOf(SIZES[i])))return i;
        return 3;
    }
    private String size(int i){return i==0?"224 КиБ":(SIZES[i]/1024)+" МиБ";}
    private int player() {return Math.max(0,Arrays.asList(PLAYERS).indexOf(read("player.name")));}
    private void root(int target) {
        section(Page.ROOT,"Настройки","Выберите, как открывать видео и что показывать во время загрузки.");
        height=100;
        boolean cinema="on".equals(read("cinema.mode"));
        row("Плеер",PLAYERS[player()]+"   ›",this::players);
        row("Экран загрузки",cinema?"Включён":"Выключен",() -> {
            if(!save("cinema.mode",cinema?"off":"on"))return;
            root(1);
            try { startForegroundService(LocalServer.intent(this)); }
            catch(RuntimeException e) { note.setText("Откройте AVStream заново"); }
            if(!cinema && !Settings.canDrawOverlays(this)) note.setText("Для показа поверх других приложений требуется разрешение Android");
        });
        row("Очередь UDP",size(sizeIndex())+"   ›",this::sizes);
        String update=UpdateHub.newer(this);
        row("Обновления",update.isEmpty()?UpdateHub.version(this)+"   ›":"Доступна "+update+"   ›",() -> updates(false));
        row("Диагностика","›",() -> diagnosis(""));
        row("Запуск видео",MODES[modeIndex(read("startup.mode"))]+"   ›",this::modes);
        back();
        focus(target);
        if(UpdateHub.checking) {
            int id=generation;
            UpdateHub.check(this,() -> {
                if(valid(id) && !update.equals(UpdateHub.newer(this))) root(rows.indexOfChild(rows.getFocusedChild()));
            });
        }
    }
    private void modes(){
        restoreFocus=5;
        section(Page.MODE,"Запуск видео","Для ссылок из каталога. При хорошей скорости быстрый режим открывает плеер после 4 МиБ, сбалансированный — после 8 МиБ. Стабильный ждёт весь буфер.");
        note.setText("Для 4K и крупных файлов сохраняется полный запас. Выбор действует со следующего запуска.");
        int active=modeIndex(read("startup.mode"));
        for(int i=0;i<KEYS.length;i++){
            final int n=i;
            row(MODES[i],i==active?"Выбран":"",()->{if(save("startup.mode",KEYS[n]))root(5);});
        }
        back(); focus(active);
    }
    private void players(){
        restoreFocus=0;
        section(Page.PLAYER,"Плеер","ViMu откроет видео напрямую. «Выбор Android» передаёт запуск системе и доступным на приставке плеерам.");
        int active=player();
        for(int i=0;i<PLAYERS.length;i++) {
            String name=PLAYERS[i];
            row(name,i==active?"Выбран":"",() -> {if(save("player.name",name))root(0);});
        }
        back(); focus(active);
    }
    private void sizes(){
        restoreFocus=2;
        section(Page.SIZE,"Очередь UDP","Очередь помогает при коротких всплесках трафика. Изменения применятся в течение нескольких секунд без перезапуска.");
        note.setText("Рекомендуем 4 МиБ");
        int active=sizeIndex();
        height=80;
        for(int i=0;i<SIZES.length;i++) {
            int kib=SIZES[i];
            row(size(i),i==active?"Выбрано":"",() -> {
                if(save("udp.request",kib+" "+UUID.randomUUID()))root(2);
            });
        }
        back(); focus(active);
        height=100;
    }
    private void diagnosis(String msg) {
        restoreFocus=4;
        section(Page.DIAG,"Диагностика","Проверяем сервер…");
        footer.setText("AVStream "+UpdateHub.version(this)+"\nЯдро MatriX.152   ·   "+(android.os.Process.is64Bit() ? "ARM64" : "ARMv7"));
        row("Запуск и поток","›",this::stats);
        row("Перезапустить сервер","↻",this::confirmRestart);
        back(); focus(0);
        int id=generation;
        note.setText(msg);
        Runnable refresh=new Runnable(){
            public void run(){
                if(!valid(id))return;
                LocalServer.inspect(state -> {
                    if(!valid(id))return;
                    String info=state==LocalServer.State.STOPPED ? "Сервер остановлен" :
                        state==LocalServer.State.UNKNOWN ? "Сервер не отвечает" :
                        state==LocalServer.State.BUSY ? "Идёт загрузка или просмотр" : "Сервер готов";
                    String queue=LocalServer.alive()?read("udp.check"):"";
                    copy.setText(info+"\n127.0.0.1:8090"+(queue.isEmpty()?"":"\n\n"+queue.replace("   ·   ","\n")));
                    ui.postDelayed(this,3000);
                });
            }
        };
        refresh.run();
    }
    private void stats(){
        section(Page.STATS,"Запуск и поток","Последний запуск из каталога");
        footer.setText("Время ответа HTTP измеряется до первой записи данных, без декодирования.");
        TextView[] values=new TextView[8];
        String[] names={"Скорость","Пиры  ·  Сиды","Кеш","Полный буфер","До GET от плеера","Ответ на первый GET","GET  ·  Range  ·  HEAD","Макс. ответ  ·  Ошибки"};
        for(int i=0;i<names.length;i++){
            LinearLayout l=box(false);
            l.setPadding(px(36),0,px(36),0);
            l.addView(label(names[i],30,SOFT,false),new LinearLayout.LayoutParams(0,-1,1));
            values[i]=label("—",30,MINT,true);
            l.addView(values[i],-2,-1);
            rows.addView(l,-1,px(84));
        }
        back(); focus(8);
        int id=generation;
        Runnable poll=new Runnable(){
            public void run(){
                if(!valid(id))return;
                if(!hasWindowFocus()){ui.postDelayed(this,1500);return;}
                long run=StartupLog.run;
                LocalServer.sample(run,s->{
                    if(!valid(id))return;
                    if(run!=StartupLog.run){ui.postDelayed(this,500);return;}
                    copy.setText("Первый пир   "+StartupLog.seconds(StartupLog.peer)
                        +"\nСписок файлов   "+StartupLog.seconds(StartupLog.metadata)
                        +"\nВыбор файла   "+StartupLog.seconds(StartupLog.select)
                        +"\nПорог запуска   "+(StartupLog.target>0?StartupLog.mib(StartupLog.target):"—")
                        +"\nПредзагрузка   "+StartupLog.seconds(StartupLog.buffer)
                        +"\nДо плеера   "+StartupLog.seconds(StartupLog.handoff));
                    if(!s.found){
                        for(TextView v:values)v.setText("—");
                        note.setText(run==0?"Пока нет запуска из каталога":"Нет активного потока для этого запуска");
                    }else{
                        note.setText(MODES[modeIndex(s.mode)]+" режим");
                        values[0].setText(StartupLog.mib((long)s.speed)+"/с");
                        values[1].setText(s.peers+"  ·  "+s.seeds);
                        values[2].setText(StartupLog.mib(s.filled)+" из "+StartupLog.mib(s.capacity));
                        values[3].setText(StartupLog.seconds(s.full));
                        values[4].setText(s.get<0||StartupLog.handoff<0?"—":"≈ "+StartupLog.seconds(
                            Math.max(0,s.get+StartupLog.select-StartupLog.handoff)));
                        values[5].setText(StartupLog.seconds(s.first));
                        values[6].setText(s.gets+"  ·  "+s.ranges+"  ·  "+s.heads);
                        values[7].setText((s.first<0?"—":StartupLog.seconds(s.max))+"  ·  "+s.errors);
                    }
                    ui.postDelayed(this,2000);
                });
            }
        };
        poll.run();
    }
    private void confirmRestart(){
        if(restarting)return;
        section(Page.RESTART,"Перезапуск","Используйте, если сервер перестал отвечать. Временные данные и открытые раздачи будут сброшены.");
        row("Перезапустить","↻",() -> {
            if(restarting)return;
            restarting=true;
            note.setText("Проверяем активность…");
            int id=generation;
            LocalServer.inspect(s -> {
                if(!valid(id) || !hasWindowFocus()){restarting=false;return;}
                if(s==LocalServer.State.BUSY){
                    restarting=false;
                    note.setText("Сначала завершите просмотр и дождитесь окончания загрузки");
                    return;
                }
                note.setText("Перезапускаем…");
                LocalServer.restart(this,msg -> {
                    restarting=false;
                    if(valid(id))diagnosis(msg);
                });
            });
        });
        row("Отмена","‹",this::onBackPressed);
        focus(1);
    }
    private void updates(boolean force){
        restoreFocus=3;
        section(Page.UPDATE,"Обновления","Сервер обновляется вместе с AVStream. Установка только с вашего подтверждения.");
        int id=generation;
        String newer=UpdateHub.newer(this);
        ReleaseClient.Release release=UpdateHub.available;
        boolean check=force || UpdateHub.checking || (release==null && !newer.isEmpty() && !UpdateHub.failed);
        if(check) {
            note.setText("Проверяем версию на GitHub…");
            back(); focus(0);
            UpdateHub.check(this,() -> {if(valid(id))updates(false);});
            return;
        }
        if(release!=null){
            note.setText("Доступна версия "+release.version);
            row("Что нового","›",() -> details(release));
        } else if(!newer.isEmpty()) note.setText("Ранее найдена версия "+newer);
        else if(UpdateHub.success(this)>0 && !UpdateHub.failed && System.currentTimeMillis()-UpdateHub.success(this)<86400000L && UpdateHub.current(this)) note.setText("Установлена последняя версия");
        long last=UpdateHub.success(this);
        footer.setText("Установлена "+UpdateHub.version(this)+(last>0?"\nПоследняя проверка "+new SimpleDateFormat("dd.MM.yyyy  HH:mm",Locale.getDefault()).format(new Date(last)):""));
        if(UpdateHub.failed)note.setText("Не удалось проверить выпуск. Повторите позже.");
        row("Проверить сейчас","›",() -> updates(true));
        boolean auto=UpdateHub.auto(this);
        row("Автопроверка",auto?"Раз в сутки":"Выкл",() -> {
            int target=rows.indexOfChild(rows.getFocusedChild());
            UpdateHub.setAuto(this,!auto);
            updates(false);
            if(!UpdateHub.checking)focus(target);
        });
        back(); focus(0);
    }
    private void details(ReleaseClient.Release release){
        selected=release;
        section(Page.INSTALL,"Версия "+release.version,release.notes.isEmpty()?"Обновление приложения и встроенного сервера.":release.notes);
        footer.setText(String.format(Locale.getDefault(),"Размер загрузки %.1f МиБ",release.size/1048576.0));
        boolean allowed=getPackageManager().canRequestPackageInstalls();
        if(allowed) {
            note.setText("После проверки файла Android запросит подтверждение установки");
            row("Скачать и установить","›",() -> startDownload(release));
        }else{
            note.setText("Сначала разрешите AVStream устанавливать обновления в настройках Android");
            row("Открыть настройки Android","›",() -> {
                try{
                    waitingPermission=true;
                    startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+getPackageName())));
                }catch(RuntimeException e){
                    waitingPermission=false;
                    note.setText("Откройте настройки установки приложений на приставке");
                }
            });
        }
        row("Позже","‹",this::onBackPressed);
        focus(1);
    }
    @Override public void onResume(){
        super.onResume();
        if(waitingPermission && page==Page.INSTALL && selected!=null){
            waitingPermission=false;
            details(selected);
        }
    }
    private static String block(LocalServer.State s){
        return s==LocalServer.State.BUSY?"Дождитесь окончания просмотра и загрузки":
               s==LocalServer.State.UNKNOWN?"Сервер не отвечает. Проверьте раздел «Диагностика»":"";
    }
    private void startDownload(ReleaseClient.Release release) {
        if(transfer!=null || installing)return;
        int id=generation;
        note.setText("Проверяем активность сервера…");
        transfer=new Thread(() -> {
            Thread worker=Thread.currentThread();
            File result=null;
            String error="";
            try{
                error=block(LocalServer.probe());
                if(error.isEmpty() && !worker.isInterrupted()){
                    result=ReleaseClient.download(getApplicationContext(),release,n -> ui.post(() -> {
                        if(valid(id) && transfer==worker)note.setText(n>=99?"Проверяем APK…":"Загрузка   "+n+" %");
                    }));
                    error=block(LocalServer.probe());
                }
            }catch(Exception e){error="Не удалось загрузить или проверить APK. Повторите позже.";}
            final File apk=result;
            final String message=error;
            ui.post(() -> {
                if(transfer==worker)transfer=null;
                if(!valid(id) || !hasWindowFocus() || apk==null || !message.isEmpty()){
                    if(apk!=null)apk.delete();
                    if(valid(id))note.setText(message.isEmpty()?"Установка отменена":message);
                    return;
                }
                installing=true;
                note.setText("Подготовка к установке…");
                InstallBridge.install(this,apk,msg -> {
                    installing=false;
                    if(valid(id))note.setText(msg);
                });
            });
        },"AVStream-download");
        transfer.start();
    }
}
