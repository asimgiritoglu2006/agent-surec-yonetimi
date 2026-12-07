$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$Host.UI.RawUI.WindowTitle = 'Agent sunucusu'
$url = 'http://127.0.0.1:8768'

function Bekle($mesaj) {
    Write-Host ''
    Write-Host $mesaj -ForegroundColor Yellow
    Write-Host 'Kapatmak için Enter tuşuna basın...'
    [void][Console]::ReadLine()
    exit 1
}

try {
    # Zaten çalışıyorsa ikinci kopyayı açma; tarayıcıyı aç.
    $mevcut = Get-NetTCPConnection -LocalPort 8768 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($mevcut) {
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($mevcut.OwningProcess)" -ErrorAction SilentlyContinue
        if ($proc -and $proc.CommandLine -match 'server\.py') {
            Write-Host "Agent zaten çalışıyor (işlem $($mevcut.OwningProcess))." -ForegroundColor Green
            $cevap = Read-Host 'Yeniden başlatılsın mı? (E/H)'
            if ($cevap -notmatch '^[eE]') { Start-Process $url; exit 0 }
            Stop-Process -Id $mevcut.OwningProcess -Force
            Start-Sleep -Seconds 1
        } else {
            Bekle "8768 portunu başka bir program kullanıyor (işlem $($mevcut.OwningProcess)). O programı kapatıp tekrar deneyin."
        }
    }

    $python = $null
    foreach ($aday in @('python', 'py')) { if (Get-Command $aday -ErrorAction SilentlyContinue) { $python = $aday; break } }
    if (-not $python) { Bekle 'Python bulunamadı. Python 3.11 veya üzerini kurun (python.org) ve kurulumda "Add to PATH" kutusunu işaretleyin.' }

    # Eksik paket varsa kur.
    & $python -c "import pypdf, openpyxl, pymysql, fpdf, docx" 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'Gerekli paketler kuruluyor...' -ForegroundColor Cyan
        & $python -m pip install -r requirements.txt
    }

    $env:PYTHONIOENCODING = 'utf-8'
    # Sunucu hazır olunca tarayıcıyı aç.
    Start-Job -ScriptBlock { param($u) for ($i = 0; $i -lt 30; $i++) { Start-Sleep -Milliseconds 700; try { Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 2 | Out-Null; Start-Process $u; break } catch {} } } -ArgumentList $url | Out-Null
    Write-Host "Agent başlatılıyor... Bu pencere açık kaldıkça site çalışır: $url" -ForegroundColor Green
    & $python -u server.py
    Bekle 'Sunucu durdu. Yukarıdaki mesajı kontrol edin.'
} catch {
    Bekle ("Hata: " + $_.Exception.Message)
}
