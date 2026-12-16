# 一键部署到 Vercel（PowerShell）
#
# 前置：
#   1. 已 `vercel login` 登录
#   2. 已在 Vercel 控制台建好 Neon 数据库（会自动注入 POSTGRES_URL）
#
# 本机网络有个坑：api.vercel.com 直连超时，必须走 127.0.0.1:7892 代理。
# 而且 Node 默认不读 HTTP_PROXY，需要 --use-env-proxy（Node 24+）。
#
# 用法：  pwsh -File scripts/deploy.ps1

$ErrorActionPreference = "Stop"

# 1) 代理：本机 WinINET 已配 7892，但命令行工具要显式声明
$env:HTTP_PROXY = "http://127.0.0.1:7892"
$env:HTTPS_PROXY = "http://127.0.0.1:7892"
$env:NO_PROXY = "127.0.0.1,localhost"
$env:NODE_OPTIONS = "--use-env-proxy"

Write-Host "==> 检查登录状态" -ForegroundColor Cyan
$who = npx --yes vercel@latest whoami 2>&1 | Out-String
if ($who -match "Logged out") {
    Write-Host "未登录。请先运行： npx vercel login" -ForegroundColor Yellow
    Write-Host "（会打印一个 device code 网址，用浏览器打开授权）" -ForegroundColor Yellow
    exit 1
}
Write-Host "已登录：$($who.Trim())" -ForegroundColor Green

# 2) 本地先过一遍构建，避免把明显坏掉的代码推上去
Write-Host "`n==> 本地构建校验" -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) {
    Write-Host "构建失败，已中止部署" -ForegroundColor Red
    exit 1
}

# 3) 关联项目（已关联会跳过）
Write-Host "`n==> 关联 Vercel 项目" -ForegroundColor Cyan
if (-not (Test-Path ".vercel/project.json")) {
    npx --yes vercel@latest link --yes
} else {
    Write-Host "已关联，跳过" -ForegroundColor DarkGray
}

# 4) 检查关键环境变量是否配了（缺了线上必挂，提前拦）
Write-Host "`n==> 检查环境变量" -ForegroundColor Cyan
$envList = npx --yes vercel@latest env ls 2>&1 | Out-String
$missing = @()
foreach ($key in @("SESSION_SECRET", "POSTGRES_URL")) {
    if ($envList -notmatch $key) { $missing += $key }
}
if ($missing.Count -gt 0) {
    Write-Host "缺少环境变量：$($missing -join ', ')" -ForegroundColor Red
    Write-Host "去 Vercel 控制台 → Settings → Environment Variables 补齐后再跑本脚本" -ForegroundColor Yellow
    Write-Host "SESSION_SECRET 生成命令：" -ForegroundColor Yellow
    Write-Host '  node -e "console.log(require(''crypto'').randomBytes(32).toString(''base64url''))"' -ForegroundColor Gray
    exit 1
}
if ($envList -notmatch "TZ") {
    Write-Host "警告：未设 TZ，日期边界会按 UTC 算（晚上 8 点后跳到第二天）" -ForegroundColor Yellow
}

# 5) 部署到生产
Write-Host "`n==> 部署到生产" -ForegroundColor Cyan
npx --yes vercel@latest deploy --prod

Write-Host "`n完成。把输出的 Production 地址填进 ../family-menu/wiki/delivery/handover.md" -ForegroundColor Green
