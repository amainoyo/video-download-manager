# Stress test - 20 simultaneous downloads
$ErrorActionPreference = 'Continue'
$baseUrl = 'http://127.0.0.1:4000/api'

$urls = @(
    'https://www.youtube.com/watch?v=STRESS001',
    'https://www.youtube.com/watch?v=STRESS002',
    'https://www.youtube.com/watch?v=STRESS003',
    'https://www.youtube.com/watch?v=STRESS004',
    'https://www.youtube.com/watch?v=STRESS005',
    'https://vimeo.com/111111111',
    'https://vimeo.com/222222222',
    'https://vimeo.com/333333333',
    'https://www.tiktok.com/@user1/video/7000000001',
    'https://www.tiktok.com/@user2/video/7000000002',
    'https://www.instagram.com/reel/C00000001/',
    'https://www.instagram.com/reel/C00000002/',
    'https://www.bilibili.com/video/BV1STRESS01',
    'https://www.bilibili.com/video/BV1STRESS02',
    'https://x.com/user1/status/1000000001',
    'https://x.com/user2/status/1000000002',
    'https://www.youtube.com/watch?v=STRESS017',
    'https://www.youtube.com/watch?v=STRESS018',
    'https://vimeo.com/444444444',
    'https://www.youtube.com/watch?v=STRESS020'
)

Write-Host "`n=== Stress Test: 20 simultaneous tasks ===" -ForegroundColor Cyan
Write-Host "Adding 20 download tasks..." -ForegroundColor Yellow

$ids = @()
foreach ($u in $urls) {
    $tmpFile = New-TemporaryFile
    try {
        $body = @{ url = $u; quality = '720p'; format = 'mp4' } | ConvertTo-Json -Compress
        Set-Content -Path $tmpFile -Value $body -Encoding UTF8 -NoNewline
        $r = (& curl.exe -s -X POST -H 'Content-Type: application/json' --data-binary "@$($tmpFile.FullName)" "$baseUrl/tasks") | ConvertFrom-Json
        if ($r.ok) {
            $ids += $r.data.id
            Write-Host "  + $($r.data.title) [$($r.data.platform)]" -ForegroundColor Green
        } else {
            Write-Host "  ✗ Failed: $($r.error.message)" -ForegroundColor Red
        }
    } finally {
        Remove-Item $tmpFile -ErrorAction SilentlyContinue
    }
}

Write-Host "`nQueued $($ids.Count) tasks." -ForegroundColor Yellow

# Wait for downloads to progress
Start-Sleep -Seconds 4

# Check status
$list = (Invoke-WebRequest -Uri "$baseUrl/tasks" -UseBasicParsing).Content | ConvertFrom-Json
$byStatus = @{}
foreach ($t in $list.data.items) {
    $cur = 0
    if ($byStatus.ContainsKey($t.status)) { $cur = $byStatus[$t.status] }
    $byStatus[$t.status] = $cur + 1
}

Write-Host "`nStatus distribution:" -ForegroundColor Cyan
foreach ($k in $byStatus.Keys) {
    Write-Host "  $k : $($byStatus[$k])" -ForegroundColor White
}

# Dashboard
$dash = (Invoke-WebRequest -Uri "$baseUrl/dashboard" -UseBasicParsing).Content | ConvertFrom-Json
Write-Host "`nDashboard:" -ForegroundColor Cyan
Write-Host "  Total tasks: $($dash.data.totalTasks)" -ForegroundColor White
Write-Host "  Today tasks: $($dash.data.todayTasks)" -ForegroundColor White
Write-Host "  Success rate: $($dash.data.successRate)%" -ForegroundColor White

# Memory
$sys = (Invoke-WebRequest -Uri "$baseUrl/system" -UseBasicParsing).Content | ConvertFrom-Json
$usedMB = [Math]::Round(($sys.data.totalMem - $sys.data.freeMem) / 1MB, 0)
Write-Host "  Memory used: $usedMB MB" -ForegroundColor White
Write-Host "  Uptime: $([Math]::Round($sys.data.uptime, 1)) s" -ForegroundColor White

Write-Host "`n✓ Stress test completed" -ForegroundColor Green