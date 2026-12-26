# Сборка AVStream 1.8.2 для Android TV

Код версии 22. Пакет `ru.aleshkiss.avstream` рассчитан на Android 9 и новее, архитектуры `arm64-v8a` и `armeabi-v7a`. Команды ниже выполняются в PowerShell из корня репозитория. Сборка не требует подключения к телевизору.

## Инструменты

Для ядра использованы Go 1.27.5 и Android NDK r27d для Windows x64 (27.3.13750724). Укажите корень NDK в `ANDROID_NDK_HOME`. Для клиента нужны Node.js 22.2 или новее, JDK 17, Android SDK Platform 34 и Build Tools 34.0.0.

Задайте `JAVA_HOME` и `ANDROID_HOME` либо добавьте `java` и `javac` в `PATH` и укажите `ANDROID_JAR` и `D8_JAR` напрямую. По умолчанию скрипт ищет в SDK файлы `platforms/android-34/android.jar` и `build-tools/34.0.0/lib/d8.jar`.

## Подготовка исходников

В [server](server/) находится модифицированный [TorrServer MatriX.152](https://github.com/YouROK/TorrServer/tree/cfefc6c99699471d96d781fe3a3e30f300fc56a5/server). Модуль `server` использует [локальную версию µTP](server/av-utp/) через `replace github.com/anacrolix/utp => ./av-utp`. Готовый файл `core182-arm64` в Git не хранится.

Подготовьте JavaScript веб-интерфейса и зависимости Go. Первый запуск требует доступа к GitHub и источникам модулей Go, если файлов ещё нет локально.

```powershell
node server/prepare-web.mjs
if ($LASTEXITCODE) { throw 'Не удалось подготовить веб-интерфейс' }
Push-Location server
try {
    go mod download
    if ($LASTEXITCODE) { throw 'Не удалось загрузить зависимости' }
    go mod verify
    if ($LASTEXITCODE) { throw 'Проверка зависимостей не пройдена' }
} finally {
    Pop-Location
}
```

Для автономной подготовки передайте `node server/prepare-web.mjs` путь к оригинальному `main.771d90de.js` из каталога `server/web/pages/template/pages/static/js` исходного TorrServer. Скрипт проверяет SHA-256 исходного файла и сохраняет обработанный вариант для `go:embed`. Подробности есть в [описании сервера](server/README.md). При заполненном кэше модулей и установленной версии Go можно задать `$env:GOPROXY='off'` и `$env:GOTOOLCHAIN='local'`.

## Сборка ядра

Запускайте команды в отдельном окне PowerShell. Настройки кросс-компиляции действуют до закрытия окна. Выходной файл появится в корне проекта.

```powershell
if (!$env:ANDROID_NDK_HOME) { throw 'Укажите ANDROID_NDK_HOME' }
$llvm = Join-Path $env:ANDROID_NDK_HOME 'toolchains/llvm/prebuilt/windows-x86_64/bin'
if (!(Test-Path -LiteralPath (Join-Path $llvm 'clang.exe'))) { throw 'Не найден Clang из NDK' }
$env:PATH = "$llvm;$env:PATH"
$env:GOOS = 'android'
$env:GOARCH = 'arm64'
$env:GOARM64 = 'v8.0'
$env:CGO_ENABLED = '1'
$env:CC = 'clang.exe --target=aarch64-linux-android21'
$env:CXX = 'clang++.exe --target=aarch64-linux-android21'
Push-Location server
try {
    go build -buildvcs=false -trimpath -tags nosqlite -ldflags '-s -w -checklinkname=0 -buildid=' -o ../core182-arm64 ./cmd
    if ($LASTEXITCODE) { throw 'Сборка ядра не удалась' }
} finally {
    Pop-Location
}
go version -m ./core182-arm64
Get-FileHash -Algorithm SHA256 ./core182-arm64
```

Контрольная сумма SHA-256 ядра ARM64 версии 1.8.2 равна `9c588a498a8315fa909161fc993b11bc77e2a32fe6ad879ace581269abd7fcd6`. Скрипт `build.mjs` сверяет её с константой `releaseHash`. На результат влияют версии компилятора, NDK, зависимости и содержимое встроенных ресурсов. Если контрольная сумма отличается, проверьте эти параметры. Для локальной проверки собственного ядра можно явно передать его путь через `--core`.

Для ARMv7 после сборки ARM64 в том же окне выполните следующие команды. В APK нужны оба файла. Параметр --core меняет только ядро ARM64 при локальной сборке без подписи.

```powershell
$env:GOARCH = 'arm'
$env:GOARM = '7'
$env:CC = 'clang.exe --target=armv7a-linux-androideabi28'
$env:CXX = 'clang++.exe --target=armv7a-linux-androideabi28'
Push-Location server
try {
    go build -buildvcs=false -trimpath -tags nosqlite -ldflags '-s -w -checklinkname=0 -buildid=' -o ../core182-armv7 ./cmd
    if ($LASTEXITCODE) { throw 'Ошибка сборки ARMv7' }
} finally { Pop-Location }
```

Контрольная сумма SHA-256 ARMv7 указана в build.mjs.

## Сборка APK

```powershell
node build.mjs
```

Скрипт запускает четыре теста логики клиента, генерирует ресурсы и манифест, собирает `classes.dex` и `classes2.dex`, упаковывает оба ядра в lib для соответствующих ABI и выводит SHA-256 APK. Этот этап выполняется локально. По умолчанию результат записывается в `dist/AVStream-1.8.2-unsigned.apk`. Существующие файлы сохраняются. Чтобы повторить сборку, укажите новое имя.

```powershell
node build.mjs --unsigned --core ./core182-arm64 --out ./dist/AVStream-local-unsigned.apk
```

Перед установкой подпишите локальную сборку собственным ключом с помощью `apksigner` из Android SDK. APK с другой подписью не сможет обновить официальный пакет.

Для владельца релизного сертификата предусмотрена команда `node build.mjs --signed`. Она принимает только штатное ядро и требует переменной `AV_SIGNING_DIR` с абсолютным путём к каталогу вне проекта. Упаковщик проверяет сертификат, формирует подпись APK Signature Scheme v2 и проверяет готовый файл `dist/AVStream-1.8.2.apk`. Секреты подписи в репозиторий не входят.

## Как воспроизвести изменения µTP

Этот шаг нужен только для сверки патча. В отдельной копии исходников из каталога `server` выполните `node ../prepare.mjs`. Скрипт получает `github.com/anacrolix/utp@v0.2.0`, сверяет сумму модуля с `go.sum`, копирует исходники в `av-utp`, меняет запуск чтения сокета в `socket.go` и добавляет `avqueue.go` и `avqueue_test.go` из корня проекта. Он также обновляет директиву `replace` в `go.mod`. Изменённый модуль распространяется по [MPL 2.0](server/av-utp/LICENSE).
