# Automated end-to-end test script (simpler version)
$ErrorActionPreference = 'Continue'
$baseUrl = 'http://127.0.0.1:4000/api'
$passCount = 0
$failCount = 0
$tmpDir = New-Item -ItemType Directory -Path ([System.IO.Path]::GetTempPath() + [System.Guid]::NewGuid()) -Force

# curl binary compatible with Windows (curl.exe) and Linux/macOS (curl)
$script:CurlBin = if (Get-Command curl.exe -ErrorAction SilentlyContinue) { 'curl.exe' } else { 'curl' }

function Test-Name {
    param([string]$Name, [scriptblock]$Block)
    Write-Host "▶ $Name..." -NoNewline
    try {
        & $Block
        Write-Host " ✓ PASS" -ForegroundColor Green
        $script:passCount++
    } catch {
        Write-Host " ✗ FAIL" -ForegroundColor Red
        Write-Host "  $($_.Exception.Message)" -ForegroundColor Red
        $script:failCount++
    }
}

function Call-Api {
    param([string]$Url, [string]$Method = 'GET', $Body = $null)
    $tmpFile = Join-Path $tmpDir.FullName "$([System.Guid]::NewGuid()).json"
    try {
        $curlArgs = @('-s', '-X', $Method, "$baseUrl$Url")
        if ($Body) {
            $json = $Body | ConvertTo-Json -Depth 10 -Compress
            Set-Content -Path $tmpFile -Value $json -Encoding UTF8 -NoNewline
            $curlArgs += @('-H', 'Content-Type: application/json', '--data-binary', "@$tmpFile")
        }
        $output = & $script:CurlBin @curlArgs
        if (-not $output) {
            throw "Empty response from server"
        }
        return $output | ConvertFrom-Json
    } finally {
        Remove-Item $tmpFile -ErrorAction SilentlyContinue
    }
}

Write-Host "`n=== Backend API E2E Tests ===" -ForegroundColor Cyan

Test-Name "Health check" {
    $r = (Invoke-WebRequest -Uri 'http://127.0.0.1:4000/health' -UseBasicParsing).Content | ConvertFrom-Json
    if (-not $r.ok) { throw "Health check failed" }
}

Test-Name "Detect YouTube URL" {
    $r = Call-Api '/detect' 'POST' @{ url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }
    if ($r.data.platform -ne 'youtube') { throw "Expected youtube, got $($r.data.platform)" }
}

Test-Name "Detect Vimeo URL" {
    $r = Call-Api '/detect' 'POST' @{ url = 'https://vimeo.com/76979871' }
    if ($r.data.platform -ne 'vimeo') { throw "Expected vimeo, got $($r.data.platform)" }
}

Test-Name "Detect Instagram Reel" {
    $r = Call-Api '/detect' 'POST' @{ url = 'https://www.instagram.com/reel/CxYzAbCdEf/' }
    if ($r.data.platform -ne 'instagram') { throw "Expected instagram, got $($r.data.platform)" }
}

Test-Name "Detect TikTok" {
    $r = Call-Api '/detect' 'POST' @{ url = 'https://www.tiktok.com/@user/video/7234567890' }
    if ($r.data.platform -ne 'tiktok') { throw "Expected tiktok, got $($r.data.platform)" }
}

Test-Name "Detect X" {
    $r = Call-Api '/detect' 'POST' @{ url = 'https://x.com/user/status/1234567890' }
    if ($r.data.platform -ne 'x') { throw "Expected x, got $($r.data.platform)" }
}

Test-Name "Detect Bilibili" {
    $r = Call-Api '/detect' 'POST' @{ url = 'https://www.bilibili.com/video/BV1GJ411x7h7' }
    if ($r.data.platform -ne 'bilibili') { throw "Expected bilibili, got $($r.data.platform)" }
}

Test-Name "Reject invalid URL" {
    $r = Call-Api '/detect' 'POST' @{ url = 'https://example.com/random' }
    if ($r.data.platform -ne 'unknown') { throw "Expected unknown, got $($r.data.platform)" }
}

Test-Name "Reject malformed URL in parse" {
    $r = Call-Api '/parse' 'POST' @{ url = 'not a url' }
    if ($r.ok) { throw "Should have failed" }
    if ($r.error.code -ne 'UNSUPPORTED_PLATFORM') { throw "Wrong error: $($r.error.code)" }
}

Test-Name "Parse YouTube (simulated)" {
    $r = Call-Api '/parse' 'POST' @{ url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }
    if (-not $r.ok) { throw "Parse failed: $($r.error.message)" }
    if ($r.data.platform -ne 'youtube') { throw "Wrong platform" }
    if (-not $r.data.title) { throw "No title" }
    if ($r.data.formats.Count -lt 2) { throw "Too few formats" }
}

Test-Name "Create download task (YouTube)" {
    $r = Call-Api '/tasks' 'POST' @{ url = 'https://www.youtube.com/watch?v=TEST001'; quality = '1080p'; format = 'mp4' }
    if (-not $r.ok) { throw "Create failed: $($r.error.message)" }
    if (-not $r.data.id) { throw "No task ID" }
    $script:taskA = $r.data.id
}

Test-Name "Create download task (Vimeo)" {
    $r = Call-Api '/tasks' 'POST' @{ url = 'https://vimeo.com/76979871'; quality = '720p'; format = 'mp4' }
    if (-not $r.ok) { throw "Create failed" }
    $script:taskB = $r.data.id
}

Test-Name "Create download task (Instagram)" {
    $r = Call-Api '/tasks' 'POST' @{ url = 'https://www.instagram.com/reel/CxYzAbCdEf/'; quality = '480p'; format = 'mp4' }
    if (-not $r.ok) { throw "Create failed" }
    $script:taskC = $r.data.id
}

Test-Name "List tasks" {
    $r = Call-Api '/tasks'
    if (-not $r.ok) { throw "List failed" }
    if ($r.data.total -lt 3) { throw "Expected >= 3 tasks, got $($r.data.total)" }
}

Test-Name "List with platform filter" {
    $r = Call-Api '/tasks?platform=youtube'
    if (-not $r.ok) { throw "Filter failed" }
}

Test-Name "Get single task" {
    if (-not $script:taskA) { throw "No task id" }
    $r = Call-Api "/tasks/$script:taskA"
    if (-not $r.ok) { throw "Get failed" }
    if ($r.data.id -ne $script:taskA) { throw "Wrong task returned" }
}

Test-Name "Dashboard stats" {
    $r = Call-Api '/dashboard'
    if (-not $r.ok) { throw "Dashboard failed" }
    if ($null -eq $r.data.totalTasks) { throw "Missing totalTasks" }
    if ($r.data.totalTasks -lt 3) { throw "Expected >= 3 tasks" }
}

Test-Name "Get settings" {
    $r = Call-Api '/settings'
    if (-not $r.ok) { throw "Settings failed" }
    if ($r.data.maxConcurrent -lt 1) { throw "Wrong maxConcurrent" }
}

Test-Name "Update settings" {
    $r = Call-Api '/settings' 'PUT' @{ maxConcurrent = 5; theme = 'dark' }
    if ($r.data.maxConcurrent -ne 5) { throw "Update failed" }
    if ($r.data.theme -ne 'dark') { throw "Theme not updated" }
    # restore
    Call-Api '/settings' 'PUT' @{ maxConcurrent = 3; theme = 'system' } | Out-Null
}

Test-Name "System info" {
    $r = Call-Api '/system'
    if (-not $r.ok) { throw "System failed" }
    if (-not $r.data.nodeVersion) { throw "No nodeVersion" }
}

Test-Name "Pause and resume cycle" {
    if (-not $script:taskA) { throw "No task id" }
    # Wait briefly to let task start
    Start-Sleep -Milliseconds 500
    $r = Call-Api "/tasks/$script:taskA/pause" 'POST'
    if ($r.ok) {
        # Paused successfully
        Start-Sleep -Milliseconds 300
        $r2 = Call-Api "/tasks/$script:taskA/resume" 'POST'
        if (-not $r2.ok) { throw "Resume failed: $($r2.error.message)" }
    } else {
        # Already finished - acceptable in fast simulated flow
        Write-Host " (already completed)" -NoNewline
    }
}

Test-Name "Cancel task" {
    # Create a fresh task and cancel it
    $r = Call-Api '/tasks' 'POST' @{ url = 'https://www.bilibili.com/video/BV1xx411c7mD'; quality = '720p'; format = 'mp4' }
    if (-not $r.ok) { throw "Create failed" }
    $tid = $r.data.id
    Start-Sleep -Milliseconds 200
    $r2 = Call-Api "/tasks/$tid/cancel" 'POST'
    if (-not $r2.ok) { throw "Cancel failed: $($r2.error.message)" }
}

Test-Name "Delete task" {
    if (-not $script:taskA) { throw "No task id" }
    $tmpFile = Join-Path $tmpDir.FullName "del.json"
    try {
        $output = & $script:CurlBin -s -X DELETE "$baseUrl/tasks/$script:taskA"
        $r = $output | ConvertFrom-Json
        if (-not $r.ok) { throw "Delete failed: $($r.error.message)" }
    } finally {
        Remove-Item $tmpFile -ErrorAction SilentlyContinue
    }
}

Test-Name "Reject malformed JSON" {
    $tmpFile = Join-Path $tmpDir.FullName "bad.json"
    try {
        Set-Content -Path $tmpFile -Value '{not-json' -NoNewline
        $output = & $script:CurlBin -s -X POST -H 'Content-Type: application/json' --data-binary "@$tmpFile" "$baseUrl/parse"
        if (-not $output) { throw "Empty response" }
        $r = $output | ConvertFrom-Json
        if ($r.ok) { throw "Should have failed" }
    } finally {
        Remove-Item $tmpFile -ErrorAction SilentlyContinue
    }
}

Test-Name "Thumbnail proxy URL validation" {
    $r = Call-Api '/thumb?url=file:///C:/windows/win.ini'
    if ($r.ok) { throw "file:// scheme should be rejected" }
    $r2 = Call-Api '/thumb?url=https://evil.example.com/x.jpg'
    if ($r2.error.code -ne 'FORBIDDEN') { throw "non-whitelist domain should be FORBIDDEN, got $($r2.error.code)" }
    $r3 = Call-Api '/thumb?url=not-a-url'
    if ($r3.ok) { throw "invalid url should be rejected" }
    $r4 = Call-Api '/thumb'
    if ($r4.ok) { throw "missing url param should be rejected" }
}

Test-Name "yt-dlp version endpoint" {
    $r = Call-Api '/system/yt-dlp'
    if (-not $r.ok) { throw "version endpoint failed: $($r.error.code)" }
    if ($r.data.version -notmatch '^\d{4}\.\d{1,2}\.\d{1,2}') { throw "bad version format: $($r.data.version)" }
}

Test-Name "Proxy URL validation" {
    $orig = Call-Api '/settings'
    $origProxy = $orig.data.proxyUrl
    try {
        # invalid scheme rejected
        $r = Call-Api '/settings' 'PUT' @{ proxyUrl = 'ftp://proxy:21' }
        if ($r.ok) { throw "ftp:// proxy should be rejected" }
        if ($r.error.code -ne 'INVALID_INPUT') { throw "Wrong code: $($r.error.code)" }
        # valid http proxy accepted and persists
        $r2 = Call-Api '/settings' 'PUT' @{ proxyUrl = 'http://127.0.0.1:7890' }
        if (-not $r2.ok) { throw "valid proxy rejected: $($r2.error.message)" }
        if ($r2.data.proxyUrl -ne 'http://127.0.0.1:7890') { throw "proxy not persisted" }
        # socks5 accepted
        $r3 = Call-Api '/settings' 'PUT' @{ proxyUrl = 'socks5://127.0.0.1:1080' }
        if (-not $r3.ok) { throw "socks5 proxy rejected" }
        # empty clears
        $r4 = Call-Api '/settings' 'PUT' @{ proxyUrl = '' }
        if (-not $r4.ok -or $r4.data.proxyUrl -ne '') { throw "empty proxy should clear setting" }
    } finally {
        Call-Api '/settings' 'PUT' @{ proxyUrl = $origProxy } | Out-Null
    }
}

Test-Name "Reject duplicate URL (409)" {
    $dupUrl = "https://www.youtube.com/watch?v=DUP$([System.Guid]::NewGuid().ToString('N').Substring(0,8))"
    $task1 = Call-Api '/tasks' 'POST' @{ url = $dupUrl; quality = '720p'; format = 'mp4' }
    if (-not $task1.ok) { throw "First task creation failed: $($task1.error.message)" }
    try {
        $r = Call-Api '/tasks' 'POST' @{ url = $dupUrl; quality = '720p'; format = 'mp4' }
        if ($r.ok) { throw "Duplicate URL should have been rejected" }
        if ($r.error.code -ne 'DUPLICATE_TASK') { throw "Wrong error code: $($r.error.code)" }
    } finally {
        Call-Api "/tasks/$($task1.data.id)" 'DELETE' | Out-Null
    }
}

Test-Name "Bulk delete by status + validation" {
    # invalid input rejected
    $bad = Call-Api '/tasks/bulk-delete' 'POST' @{ }
    if ($bad.ok) { throw "bulk-delete without ids/status should fail" }
    if ($bad.error.code -ne 'INVALID_INPUT') { throw "Wrong code: $($bad.error.code)" }
    # create two tasks then delete them by ids
    $u1 = "https://www.youtube.com/watch?v=BD$([System.Guid]::NewGuid().ToString('N').Substring(0,8))"
    $u2 = "https://www.youtube.com/watch?v=BE$([System.Guid]::NewGuid().ToString('N').Substring(0,8))"
    $t1 = Call-Api '/tasks' 'POST' @{ url = $u1; quality = '720p'; format = 'mp4' }
    $t2 = Call-Api '/tasks' 'POST' @{ url = $u2; quality = '720p'; format = 'mp4' }
    if (-not $t1.ok -or -not $t2.ok) { throw "task creation failed" }
    $r = Call-Api '/tasks/bulk-delete' 'POST' @{ ids = @($t1.data.id, $t2.data.id, 'nonexistent-id') }
    if (-not $r.ok) { throw "bulk-delete failed: $($r.error.message)" }
    if ($r.data.deleted -ne 2 -or $r.data.total -ne 2) { throw "Expected deleted=2, got $($r.data.deleted)/$($r.data.total)" }
}

Test-Name "History export CSV/JSON" {
    $csv = (& $script:CurlBin -s "$baseUrl/tasks/export?format=csv") -join "`n"
    if ($csv -notmatch 'quality,format,status') { throw "CSV header missing" }
    $json = Call-Api '/tasks/export?format=json'
    $arr = @($json)  # raw array (not the {ok,data} envelope)
    if ($arr.Count -lt 1 -or $null -eq $arr[0].id) { throw "JSON export malformed" }
}

Test-Name "Playlist parse (simulated)" {
    $r = Call-Api '/playlist' 'POST' @{ url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLtest123' }
    if (-not $r.ok) { throw "playlist parse failed: $($r.error.message)" }
    if (@($r.data.entries).Count -lt 1) { throw "playlist has no entries" }
    if (-not $r.data.entries[0].url) { throw "entry missing url" }
}

Test-Name "Settings filenameTemplate validation" {
    $bad = Call-Api '/settings' 'PUT' @{ filenameTemplate = '../evil/%(title)s' }
    if ($bad.ok) { throw "template with .. should be rejected" }
    $good = Call-Api '/settings' 'PUT' @{ filenameTemplate = '%(title)s.%(ext)s' }
    if (-not $good.ok) { throw "valid template rejected: $($good.error.message)" }
    Call-Api '/settings' 'PUT' @{ filenameTemplate = '%(title)s [%(id)s].%(ext)s' } | Out-Null
}

Write-Host "`n================================" -ForegroundColor Cyan
Write-Host "Passed: $passCount" -ForegroundColor Green
Write-Host "Failed: $failCount" -ForegroundColor $(if ($failCount -eq 0) { 'Green' } else { 'Red' })
Write-Host "================================`n" -ForegroundColor Cyan

Remove-Item $tmpDir.FullName -Recurse -Force -ErrorAction SilentlyContinue
if ($failCount -gt 0) { exit 1 }