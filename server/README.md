# Ядро AVStream 1.8.0 для Android ARM64

Основа ядра — [TorrServer MatriX.152](https://github.com/YouROK/TorrServer/tree/MatriX.152). Лицензия GPLv3 находится в [LICENSE](LICENSE). Архив [исходного выпуска](https://codeload.github.com/YouROK/TorrServer/zip/refs/tags/MatriX.152) имеет SHA-256 `27ce0f2622a8fe760cd5551217a87948c9a582a3d74af08da3e6681dafb77212`.

## Изменения AVStream от 20 декабря 2026 года

В [go.mod](go.mod) модуль [anacrolix/utp v0.2.0](https://github.com/anacrolix/utp/tree/v0.2.0) заменён локальным модулем [av-utp](av-utp). Файл `socket.go` подключает очередь приёма UDP из `avqueue.go`. Проверки находятся в `avqueue_test.go`. Очередь читает `udp.request` и записывает `udp.check` в каталоге Android-приложения `ru.aleshkiss.avstream`. На эти исходники распространяется [MPL 2.0](av-utp/LICENSE).

Встроенный веб-интерфейс работает с сервером, который отдал страницу. Для поиска постеров используется ключ TMDB из настроек сервера. В обеих версиях HTML удалены подключение Firebase Analytics, его конфигурация и загрузка шрифтов Google. Имена статических файлов и ETag обновлены, чтобы браузер получил исправленную версию.

Файл [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) содержит сведения о лицензиях Go, связанных модулей и веб-интерфейса. Библиотеки Windows, ресурсы Windows и модуль iOS в сборке Android не используются.

## Подготовка веб-интерфейса

Выполните из каталога `server` команду `node prepare-web.mjs` перед сборкой `./cmd`. Скрипт загружает единственный недостающий файл `main.771d90de.js` из тега MatriX.152, проверяет SHA-256 и заменяет в памяти адрес разработчика и резервный ключ TMDB. На диск записывается только очищенный `main.407fc27b.js`. При повторном запуске скрипт проверяет уже подготовленный файл.

Для работы без сети распакуйте исходный архив TorrServer и передайте путь к оригиналу из `server/web/pages/template/pages/static/js/main.771d90de.js` первым аргументом скрипта. Зависимости Go также должны быть в локальном кеше.

| Файл | SHA-256 |
| --- | --- |
| Исходный JS | `0f6325af9afc73e25e0e09ec3295e843421280504c68e0bf9c2a5420ae87c8fb` |
| Очищенный JS | `6417794c5b698d5b0a7d0285705c9102ae7753351dcfd2e14b54572602d765a2` |
| Ядро Android ARM64 | `0a8150138d323b4c095ce2ab54058bd48067922c458c30cf09885082e8c12c2e` |

После подготовки все 42 файла из `web/pages/template/pages` встраиваются в ядро через `go:embed`. Контрольная сумма ядра получена с Go 1.27.5, Android NDK r27d для Windows, целью `aarch64-linux-android21` и параметрами сборки ниже.

```powershell
# Из каталога server, с каталогом bin компилятора NDK в PATH
node prepare-web.mjs
if ($LASTEXITCODE) { throw 'Web bundle preparation failed' }
$env:GOOS = 'android'
$env:GOARCH = 'arm64'
$env:CGO_ENABLED = '1'
$env:CC = 'clang.exe --target=aarch64-linux-android21'
$env:CXX = 'clang++.exe --target=aarch64-linux-android21'
go build -buildvcs=false -trimpath -tags nosqlite -ldflags '-s -w -checklinkname=0 -buildid=' -o ../AVStream-core-arm64 ./cmd
if ($LASTEXITCODE) { throw 'Core build failed' }
Get-FileHash ../AVStream-core-arm64 -Algorithm SHA256
```

## Изменение исходников интерфейса

Исходники React, `yarn.lock` и генератор TorrServer находятся в [ui-src](ui-src). Статические ресурсы каталога `public` хранятся в единственном экземпляре рядом с `go:embed`. Команды ниже восстанавливают структуру исходного проекта во временной папке и собирают интерфейс с изменениями. Потребуются Go, Node.js и Yarn Classic. Откройте новую сессию PowerShell без переменных кросс-компиляции и перейдите в каталог `server`.

```powershell
$scratch = New-Item -ItemType Directory -Path (Join-Path ([System.IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
Copy-Item -LiteralPath ui-src/web -Destination $scratch.FullName -Recurse
Copy-Item -LiteralPath ui-src/gen_web.go -Destination $scratch.FullName
Get-ChildItem -LiteralPath web/pages/template/pages -File |
  Where-Object { $_.Name -notin @('index.html', 'asset-manifest.json') } |
  Copy-Item -Destination (Join-Path $scratch.FullName 'web/public')
New-Item -ItemType Directory -Path (Join-Path $scratch.FullName 'server/web/pages/template') -Force | Out-Null
Push-Location $scratch.FullName
try {
  go run gen_web.go
  if ($LASTEXITCODE) { throw 'UI build failed' }
  Write-Output (Join-Path $scratch.FullName 'server/web/pages/template')
} finally {
  Pop-Location
}
```

Проверьте результат. Для собственной версии перенесите сгенерированные `html.go`, `route.go` и папку `pages` в `web/pages/template`, сохранив `serve.go` и его тесты. После такой замены запускайте сборку Go напрямую, пропуская подготовку исходного JS. Контрольные суммы собственной версии будут другими.
