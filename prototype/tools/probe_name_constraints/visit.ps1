# Spec B002, plan step 0.5: the author switches the probe pages himself at the PC (one run per page), no round trip per page.
# Pages in order: a, b, c, d, then a again (trust still on). Each page is a new run of AtlasNameProbe.exe; Enter stops it and
# starts the next one. The home address is read from data\probe_cert\home.txt (outside git).
#   powershell -ExecutionPolicy Bypass -File prototype\tools\probe_name_constraints\visit.ps1
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')
$dir = Join-Path $root 'data\probe_cert'
$exe = Join-Path $dir 'bin\AtlasNameProbe.exe'
$ip = (Get-Content (Join-Path $dir 'home.txt') -TotalCount 1).Trim()
Get-Process AtlasNameProbe -ErrorAction SilentlyContinue | Stop-Process -Force

$letters = @{ a = 'а'; b = 'б'; c = 'в'; d = 'г' }
$expect = @{ a = 'большая буква «а» на белом'; b = 'ошибка: подключение не защищено'; c = 'ошибка: подключение не защищено'; d = 'ошибка (или «г» — тоже результат)' }
$n = 0
foreach ($page in 'a', 'b', 'c', 'd', 'a') {
    $n++
    $p = Start-Process -FilePath $exe -ArgumentList @('serve', $page, '--address', $ip) -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $dir "run-visit-$n-$page.out") -RedirectStandardError (Join-Path $dir "run-visit-$n-$page.err")
    Start-Sleep -Seconds 2
    Write-Host ""
    Write-Host "Шаг $n из 5. Страница «$($letters[$page])»" -ForegroundColor Cyan
    Write-Host "  На айфоне закройте прошлую вкладку, откройте новую и введите:"
    Write-Host "      https://${ip}:5090/$page" -ForegroundColor Yellow
    Write-Host "  Ожидаем: $($expect[$page]). На «Посетить веб-сайт» НЕ нажимать."
    Write-Host "  Запомните, что показал телефон."
    Read-Host "  Затем нажмите Enter здесь"
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
}
Write-Host ""
Write-Host "Готово. Напишите, что показал телефон на каждом шаге (1–5)." -ForegroundColor Green
Read-Host "Enter — закрыть"
