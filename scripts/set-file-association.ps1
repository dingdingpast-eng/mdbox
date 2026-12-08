<#
.SYNOPSIS
    Registers peek as a handler for its supported file formats, or removes it.

.DESCRIPTION
    Everything is written under HKCU, so no administrator rights are needed and
    nothing outside the current user is touched.

    Three ProgIDs are created - peek.Markdown, peek.Text and peek.Code - so
    Explorer shows a sensible type name for each group instead of calling every
    file a "Markdown document". The extension list itself comes from
    src/formats.js via scripts/list-associations.js, which keeps a single source
    of truth.

    Windows 10 and 11 keep the user's last explicit choice in the hash-protected
    UserChoice key, which takes precedence over any class registration and cannot
    be removed programmatically (the key is invisible to enumeration and both
    Remove-Item and reg.exe return "Access is denied"). Extensions that already
    have a UserChoice therefore need one confirmation from the user; the rest
    take effect immediately.

.PARAMETER Unregister
    Undo: remove all peek ProgIDs and restore the previous extension values.

.PARAMETER PromptUser
    For every extension that still needs confirmation, open the Windows "open
    with" dialog in turn.

.PARAMETER DryRun
    Print what would be written without touching the registry.

.EXAMPLE
    .\set-file-association.ps1
    .\set-file-association.ps1 -PromptUser
    .\set-file-association.ps1 -Unregister
#>

[CmdletBinding()]
param(
    [switch]$Unregister,
    [switch]$PromptUser,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$ElectronExe = Join-Path $Root 'node_modules\electron\dist\electron.exe'
$IconPath = Join-Path $Root 'assets\peek.ico'
$BackupFile = Join-Path $Root '.cache\file-association-backup.json'
$ListScript = Join-Path $Root 'scripts\list-associations.js'

$ClassesRoot = 'HKCU:\Software\Classes'
$UserChoiceBase = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts'

# Type names shown by Explorer's Properties dialog and file-type lists.
$TypeNames = @{
    'peek.Markdown' = 'peek Markdown 文档'
    'peek.Text'     = 'peek 文本文件'
    'peek.Code'     = 'peek 代码与配置文件'
}

function Write-Step {
    param([string]$Message)
    Write-Host "  $Message"
}

function Invoke-RegistryWrite {
    param([string]$Description, [scriptblock]$Action)
    if ($DryRun) {
        Write-Step "[dry-run] $Description"
        return
    }
    & $Action
    Write-Step $Description
}

# Tell Explorer that associations changed so icons and "open with" refresh
# without a reboot or a manual explorer restart.
function Update-ShellAssociations {
    if ($DryRun) { return }
    try {
        Add-Type -Namespace Peek -Name Shell32 -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("shell32.dll")]
public static extern void SHChangeNotify(int eventId, int flags, System.IntPtr item1, System.IntPtr item2);
'@ -ErrorAction Stop
        [Peek.Shell32]::SHChangeNotify(0x08000000, 0x0000, [System.IntPtr]::Zero, [System.IntPtr]::Zero)
    } catch {
        # A failed notification only means the icon may look stale until logon.
        Write-Step "（提示：图标刷新通知失败，重新登录后生效）"
    }
}

function Get-UserChoiceKey {
    param([string]$Extension)
    return Join-Path (Join-Path $UserChoiceBase $Extension) 'UserChoice'
}

<#
    Removes the unnamed (default) value of a key.

    Remove-ItemProperty validates -Name and refuses an empty string, which is
    exactly the name of the default value, so the .NET registry API is used
    instead.
#>
function Remove-DefaultValue {
    param([string]$KeyPath)

    $subKey = $KeyPath -replace '^HKCU:\\', ''
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($subKey, $true)
    if ($null -eq $key) { return }
    try {
        $key.DeleteValue('', $false)
    } finally {
        $key.Close()
    }
}

<#
    Reads the extension list from src/formats.js.

    Node is already a hard requirement for this project, so shelling out to it
    is cheaper than keeping a second copy of the list in PowerShell.
#>
function Get-FormatGroups {
    if (-not (Test-Path $ListScript)) {
        throw "找不到 $ListScript"
    }

    $raw = & node $ListScript 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "读取格式清单失败：$raw"
    }

    $parsed = ($raw -join "`n") | ConvertFrom-Json
    if (-not $parsed -or -not $parsed.progIds) {
        throw '格式清单为空'
    }
    return $parsed.progIds
}

function Get-UserChoiceProgId {
    param([string]$Extension)
    $key = Get-UserChoiceKey -Extension $Extension
    if (-not (Test-Path $key)) { return $null }
    return (Get-ItemProperty -Path $key -Name 'ProgId' -ErrorAction SilentlyContinue).ProgId
}

<#
    Windows keeps two association records under FileExts\<ext>:

      UserChoice        the old one, hash-protected: the key is invisible to
                        enumeration and both Remove-Item and reg.exe answer
                        "Access is denied", even for the key owner.
      UserChoiceLatest  the Windows 11 22H2+ one. It holds a ProgId subkey and
                        CAN be deleted by the owning user.

    So UserChoiceLatest is cleared (letting the class registration below take
    effect) and UserChoice is only reported, because a few system extensions
    (.txt among them) have a legacy handler in HKLM that wins over our HKCU
    class mapping until a UserChoice exists.
#>
function Clear-UserChoiceLatest {
    param([string]$Extension)

    $key = Join-Path (Get-UserChoiceKey -Extension $Extension) '..'
    $latest = Join-Path (Join-Path $UserChoiceBase $Extension) 'UserChoiceLatest'
    if (-not (Test-Path $latest)) { return }

    try {
        Remove-Item -Path $latest -Recurse -Force -ErrorAction Stop
        Write-Step "已清除 $Extension 的 UserChoiceLatest"
    } catch {
        Write-Step "无法清除 $Extension 的 UserChoiceLatest：$($_.Exception.Message)"
    }
}

function Test-UserChoicePointsTo {
    param([string]$Extension, [string]$ProgId)
    return (Get-UserChoiceProgId -Extension $Extension) -eq $ProgId
}

<#
    Windows hides UserChoice behind a protection that blocks deletion even for
    the key owner, so this is best effort only. When it fails the caller falls
    back to asking the user for one confirmation.
#>
function TryRemoveUserChoice {
    param([string]$Extension)

    $key = Get-UserChoiceKey -Extension $Extension
    if (-not (Test-Path $key)) { return $true }

    try {
        Remove-Item -Path $key -Recurse -Force -ErrorAction Stop
        Write-Step "已清除 $Extension 的 UserChoice"
        return $true
    } catch {
        return $false
    }
}

function Show-OpenWithDialog {
    param([string]$FilePath)

    $signature = @'
using System;
using System.Runtime.InteropServices;

public static class PeekOpenWith {
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    public static extern int SHOpenWithDialog(IntPtr hwndParent, ref OPENASINFO poainfo);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct OPENASINFO {
        [MarshalAs(UnmanagedType.LPWStr)] public string pcszFile;
        [MarshalAs(UnmanagedType.LPWStr)] public string pcszClass;
        public uint oaifInFlags;
    }
}
'@

    if (-not ([System.Management.Automation.PSTypeName]'PeekOpenWith').Type) {
        try {
            Add-Type -TypeDefinition $signature -ErrorAction Stop
        } catch {
            Write-Step "无法加载 SHOpenWithDialog，请手动右键文件 → 打开方式"
            return
        }
    }

    # OAIF_ALLOW_REGISTRATION (0x1) keeps "always use" available in the dialog.
    $info = New-Object PeekOpenWith+OPENASINFO
    $info.pcszFile = $FilePath
    $info.pcszClass = $null
    $info.oaifInFlags = 0x1

    try {
        $hr = [PeekOpenWith]::SHOpenWithDialog([System.IntPtr]::Zero, [ref]$info)
        if ($hr -ne 0) { Write-Step "对话框返回 0x$('{0:X}' -f $hr)" }
    } catch {
        Write-Step "无法弹出对话框：$($_.Exception.Message)"
    }
}

function New-SampleFile {
    param([string]$Extension, [string]$ProgId)

    $dir = Join-Path $Root '.cache\association-samples'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $sample = Join-Path $dir ("sample" + $Extension)

    $body = switch -Wildcard ($ProgId) {
        '*.Markdown' { "# peek`n`n用于确认文件关联的示例文档。`n" }
        '*.Text'     { "peek 文本文件示例。`n" }
        default      { "{ `"peek`": `"用于确认文件关联的示例`" }`n" }
    }

    Set-Content -Path $sample -Value $body -Encoding UTF8
    return $sample
}

function Backup-CurrentState {
    param($Groups)

    if ($DryRun) { return }

    # Never overwrite an existing backup: a second run would record our own
    # values as the "original" state and make -Unregister restore the wrong
    # thing.
    if (Test-Path $BackupFile) {
        Write-Step "沿用已有备份 $BackupFile"
        return
    }

    $backup = @{ extensions = @{}; userChoice = @{} }

    foreach ($group in $Groups) {
        foreach ($ext in $group.extensions) {
            $key = Join-Path $ClassesRoot $ext
            $value = $null
            if (Test-Path $key) {
                $value = (Get-ItemProperty -Path $key -Name '(default)' -ErrorAction SilentlyContinue).'(default)'
            }
            $backup.extensions[$ext] = @{ existed = (Test-Path $key); defaultValue = $value }

            $progId = Get-UserChoiceProgId -Extension $ext
            if ($progId) {
                $uc = Get-ItemProperty -Path (Get-UserChoiceKey -Extension $ext) -ErrorAction SilentlyContinue
                $backup.userChoice[$ext] = @{ progId = $progId; hash = $uc.Hash }
            }
        }
    }

    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $BackupFile) | Out-Null
    ($backup | ConvertTo-Json -Depth 6) | Set-Content -Path $BackupFile -Encoding UTF8
    Write-Step "已备份原关联到 $BackupFile"
}

function Register-Peek {
    param($Groups)

    if (-not (Test-Path $ElectronExe)) {
        throw "找不到 Electron：$ElectronExe`n请先在本目录运行 pnpm install 和 node scripts\ensure-electron.js"
    }
    if (-not (Test-Path $IconPath)) {
        Write-Step "警告：图标不存在，将使用 Electron 默认图标（$IconPath）"
    }

    # The app directory is passed explicitly, then the file Windows selected.
    # electron.exe is a GUI-subsystem binary, so no console window appears.
    $command = '"{0}" "{1}" "%1"' -f $ElectronExe, $Root
    $iconValue = '"{0}",0' -f $IconPath

    foreach ($group in $Groups) {
        $progId = $group.progId
        $progIdKey = Join-Path $ClassesRoot $progId
        $typeName = $TypeNames[$progId]
        if (-not $typeName) { $typeName = 'peek 文件' }

        Write-Host "注册 $progId（$($group.extensions.Count) 个扩展名）"

        Invoke-RegistryWrite "写入 $progId 类型名" {
            New-Item -Path $progIdKey -Force | Out-Null
            Set-ItemProperty -Path $progIdKey -Name '(default)' -Value $typeName
        }
        Invoke-RegistryWrite "写入 $progId 图标" {
            New-Item -Path (Join-Path $progIdKey 'DefaultIcon') -Force | Out-Null
            Set-ItemProperty -Path (Join-Path $progIdKey 'DefaultIcon') -Name '(default)' -Value $iconValue
        }
        Invoke-RegistryWrite "写入 $progId 打开命令" {
            New-Item -Path (Join-Path $progIdKey 'shell\open\command') -Force | Out-Null
            Set-ItemProperty -Path (Join-Path $progIdKey 'shell\open\command') -Name '(default)' -Value $command
        }

        foreach ($ext in $group.extensions) {
            $extKey = Join-Path $ClassesRoot $ext
            $contentType = if ($group.kind -eq 'markdown') { 'text/markdown' } else { 'text/plain' }

            Invoke-RegistryWrite "把 $ext 指向 $progId" {
                New-Item -Path $extKey -Force | Out-Null
                Set-ItemProperty -Path $extKey -Name '(default)' -Value $progId
                Set-ItemProperty -Path $extKey -Name 'Content Type' -Value $contentType -ErrorAction SilentlyContinue
                Set-ItemProperty -Path $extKey -Name 'PerceivedType' -Value 'text' -ErrorAction SilentlyContinue
            }

            if (-not $DryRun) {
                # The new-style record can always be removed, which is what makes
                # the class mapping below take effect on Windows 11.
                Clear-UserChoiceLatest -Extension $ext

                $current = Get-UserChoiceProgId -Extension $ext
                if ($current -and $current -ne $progId) {
                    # Not fatal: the user simply has to confirm once.
                    [void](TryRemoveUserChoice -Extension $ext)
                }
            }

            $openWith = Join-Path $UserChoiceBase "$ext\OpenWithProgids"
            Invoke-RegistryWrite "把 $progId 加入 $ext 的候选列表" {
                New-Item -Path $openWith -Force | Out-Null
                New-ItemProperty -Path $openWith -Name $progId -Value ([byte[]]@()) -PropertyType Binary -Force | Out-Null
            }
        }
    }

    Update-ShellAssociations
}

function Unregister-Peek {
    param($Groups)

    $allProgIds = @($Groups | ForEach-Object { $_.progId })
    $allExtensions = @($Groups | ForEach-Object { $_.extensions } | ForEach-Object { $_ })

    foreach ($progId in $allProgIds) {
        $progIdKey = Join-Path $ClassesRoot $progId
        if (Test-Path $progIdKey) {
            Invoke-RegistryWrite "删除 $progId" { Remove-Item -Path $progIdKey -Recurse -Force }
        } else {
            Write-Step "$progId 本来就不存在"
        }
    }

    $backup = $null
    if (Test-Path $BackupFile) {
        $backup = Get-Content -Path $BackupFile -Raw | ConvertFrom-Json
    }

    foreach ($ext in $allExtensions) {
        $extKey = Join-Path $ClassesRoot $ext
        if (Test-Path $extKey) {
            $current = (Get-ItemProperty -Path $extKey -Name '(default)' -ErrorAction SilentlyContinue).'(default)'
            if ($allProgIds -contains $current) {
                $previous = $null
                if ($backup -and $backup.extensions.$ext) { $previous = $backup.extensions.$ext.defaultValue }
                if ($previous) {
                    Invoke-RegistryWrite "恢复 $ext 的默认值 = $previous" {
                        Set-ItemProperty -Path $extKey -Name '(default)' -Value $previous
                    }
                } else {
                    Invoke-RegistryWrite "移除 $ext 的默认值" { Remove-DefaultValue -KeyPath $extKey }
                }
            }
        }

        $openWith = Join-Path $UserChoiceBase "$ext\OpenWithProgids"
        if (Test-Path $openWith) {
            foreach ($progId in $allProgIds) {
                $hasValue = $null -ne (Get-ItemProperty -Path $openWith -Name $progId -ErrorAction SilentlyContinue)
                if ($hasValue) {
                    Invoke-RegistryWrite "从 $ext 候选列表移除 $progId" {
                        Remove-ItemProperty -Path $openWith -Name $progId -Force -ErrorAction SilentlyContinue
                    }
                }
            }
        }
    }

    # UserChoice is deliberately not restored. Registering never modified it
    # (Windows blocks that), so whatever the user picked is still in effect.
    Update-ShellAssociations
}

function Get-PendingExtensions {
    param($Groups)

    # Extensions Windows resolves through a legacy system handler even when the
    # HKCU class mapping points at us. Verified empirically: with no UserChoice
    # and HKCU\.txt = peek.Text, ShellExecute still starts NOTEPAD because HKLM
    # carries .txt -> txtfilelegacy plus PerceivedType=text and
    # SystemFileAssociations\text. Only a UserChoice can override that, and
    # UserChoice can only be created by the user.
    $stubborn = @('.txt')

    $pending = @()
    foreach ($group in $Groups) {
        foreach ($ext in $group.extensions) {
            $current = Get-UserChoiceProgId -Extension $ext
            $blocked = $current -and $current -ne $group.progId
            $stuck = -not $current -and ($stubborn -contains $ext)

            if ($blocked -or $stuck) {
                $pending += [pscustomobject]@{
                    extension = $ext
                    progId    = $group.progId
                    current   = if ($current) { $current } else { '(Windows 系统默认)' }
                }
            }
        }
    }
    return $pending
}

# ---------------------------------------------------------------------------

$groups = Get-FormatGroups

Write-Host ''
Write-Host '============================================'
if ($Unregister) {
    Write-Host '  撤销 peek 的文件关联'
} else {
    Write-Host '  把常见文本格式关联到 peek'
}
Write-Host '============================================'
Write-Host "  项目目录: $Root"
$totalExtensions = ($groups | ForEach-Object { $_.extensions.Count } | Measure-Object -Sum).Sum
Write-Host "  扩展名  : $totalExtensions 个，分 $($groups.Count) 组"
if ($DryRun) { Write-Host '  模式    : 仅预演，不写注册表' }
Write-Host ''

if ($Unregister) {
    Unregister-Peek -Groups $groups
    Write-Host ''
    Write-Host '已撤销。'
    Write-Host ''
    exit 0
}

Backup-CurrentState -Groups $groups
Register-Peek -Groups $groups

Write-Host ''

if ($DryRun) {
    Write-Host '预演结束，未改动注册表。'
    Write-Host ''
    exit 0
}

$pending = Get-PendingExtensions -Groups $groups

if ($pending.Count -eq 0) {
    Write-Host "完成：$totalExtensions 个扩展名都已由 peek 打开，无需额外确认。"
    Write-Host ''
    exit 0
}

Write-Host "有 $($pending.Count) 个扩展名被你之前的设置占用，需要确认一次才能改过来："
Write-Host ''
foreach ($item in $pending) {
    Write-Host ("  {0,-12} 当前 -> {1}" -f $item.extension, $item.current)
}
Write-Host ''
Write-Host '其余扩展名已立即生效。'
Write-Host 'Windows 会保护"默认应用"选择，任何程序都无法代替你点击确认。'
Write-Host ''

if ($PromptUser) {
    $index = 0
    foreach ($item in $pending) {
        $index += 1
        Write-Host "[$index/$($pending.Count)] 正在确认 $($item.extension) ……"
        $sample = New-SampleFile -Extension $item.extension -ProgId $item.progId
        Show-OpenWithDialog -FilePath $sample
        if (Test-UserChoicePointsTo -Extension $item.extension -ProgId $item.progId) {
            Write-Host "      $($item.extension) 已确认"
        } else {
            Write-Host "      $($item.extension) 尚未确认，可稍后再来"
        }
    }
} else {
    Write-Host '二选一完成确认：'
    Write-Host '  A) 右键对应文件 → 打开方式 → 选择其他应用 → 选 peek → 勾选"始终使用"'
    Write-Host '  B) 重新运行 set-default.cmd confirm，脚本会逐个弹出该对话框'
    Write-Host ''
    Write-Host '  （也可以在 设置 → 应用 → 默认应用 → 按文件类型指定默认应用 里搜索对应扩展名）'
}

Write-Host ''
Write-Host '撤销：set-default.cmd unset'
Write-Host ''
