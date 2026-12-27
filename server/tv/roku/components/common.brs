' Shared by every screen: Radiant's Noir colours and type, talking to Radiant, and small formatting helpers.

function Ink() as object
    return {
        bg: "0x14112AFF", ink: "0xFFFFFFFF", ink2: "0xCBC7E2FF", ink3: "0x9D98BDFF",
        dark: "0x0E0B18FF", acc: "0xC9C3FFFF", bolt: "0xFFD66BFF", good: "0x7EE2A8FF", bad: "0xFF8F9EFF"
    }
end function

' Mona Sans, the same type as Radiant on the web. weight: Regular, Medium, SemiBold, Bold, ExtraBold
function Font(weight as string, size as integer) as object
    f = CreateObject("roSGNode", "Font")
    f.uri = "pkg:/fonts/MonaSans-" + weight + ".ttf"
    f.size = size
    return f
end function

function NewLabel(weight as string, size as integer, color as string) as object
    l = CreateObject("roSGNode", "Label")
    l.font = Font(weight, size)
    l.color = color
    return l
end function

' Ask Radiant for something. The answer arrives at the sub named in cb; read it with TakeTask(ev).
sub Api(method as string, path as string, body as dynamic, cb as string, tag = "" as string)
    t = CreateObject("roSGNode", "Fetch")
    req = { method: method, url: m.global.server + "/api" + path, tag: tag }
    if body <> invalid then req.body = body
    t.request = req
    t.observeField("response", cb)
    if m.tasks = invalid then m.tasks = []
    m.tasks.push(t)
    t.control = "RUN"
end sub

function TakeTask(ev as object) as object
    t = ev.getRoSGNode()
    r = ev.getData()
    if m.tasks <> invalid then
        for i = m.tasks.count() - 1 to 0 step -1
            if m.tasks[i].isSameNode(t) then m.tasks.delete(i)
        end for
    end if
    if r = invalid then r = { status: 0, error: "No answer." }
    if r.status = 401 then m.top.getScene().callFunc("signedOut", {})
    return r
end function

function Ok(r as object) as boolean
    return r.status >= 200 and r.status < 300 and r.data <> invalid
end function

' Encodes text for a web address. Written out by hand: real Roku TVs don't allow roUrlTransfer on the screen thread.
function UrlEsc(s as dynamic) as string
    t = AnyStr(s)
    out = ""
    hexd = "0123456789ABCDEF"
    for i = 1 to Len(t)
        ch = Mid(t, i, 1)
        c = Asc(ch)
        if (c >= 48 and c <= 57) or (c >= 65 and c <= 90) or (c >= 97 and c <= 122) or c = 45 or c = 46 or c = 95 or c = 126 then
            out = out + ch
        else
            enc = []
            if c < 128 then
                enc = [c]
            else if c < 2048 then
                enc = [192 + Int(c / 64), 128 + (c mod 64)]
            else
                enc = [224 + Int(c / 4096), 128 + (Int(c / 64) mod 64), 128 + (c mod 64)]
            end if
            for each b in enc
                out = out + "%" + Mid(hexd, Int(b / 16) + 1, 1) + Mid(hexd, (b mod 16) + 1, 1)
            end for
        end if
    end for
    return out
end function

function AnyStr(v as dynamic) as string
    if v = invalid then return ""
    t = type(v)
    if t = "roString" or t = "String" then return v
    if t = "roInt" or t = "Integer" or t = "roInteger" or t = "LongInteger" or t = "roLongInteger" then return v.toStr()
    if t = "roFloat" or t = "Float" or t = "Double" or t = "roDouble" then return Str(v).trim()
    if t = "roBoolean" or t = "Boolean" then
        if v then return "true"
        return "false"
    end if
    return ""
end function

function Num(v as dynamic) as float
    if v = invalid then return 0
    t = type(v)
    if t = "roString" or t = "String" then return Val(v)
    if t = "roBoolean" or t = "Boolean" then return 0
    return v
end function

' "1h 02m", "42m"
function Mins(sec as dynamic) as string
    s = Int(Num(sec))
    h = Int(s / 3600)
    mm = Int((s mod 3600) / 60)
    if h > 0 then
        pad = mm.toStr()
        if mm < 10 then pad = "0" + pad
        return h.toStr() + "h " + pad + "m"
    end if
    return mm.toStr() + "m"
end function

function Bytes(b as dynamic) as string
    v = Num(b)
    if v <= 0 then return ""
    units = ["B", "KB", "MB", "GB", "TB"]
    i = 0
    while v >= 1024 and i < 4
        v = v / 1024
        i = i + 1
    end while
    if v >= 100 or i = 0 then return Int(v).toStr() + " " + units[i]
    return (Int(v * 10) / 10).toStr() + " " + units[i]
end function

function Year(it as object) as string
    y = AnyStr(it.year)
    if y = "" and it.date <> invalid then y = Left(AnyStr(it.date), 4)
    return y
end function

function Join(parts as object, sep as string) as string
    out = ""
    for each p in parts
        s = AnyStr(p)
        if s <> "" then
            if out <> "" then out = out + sep
            out = out + s
        end if
    end for
    return out
end function

' A row or grid of titles for RowList / MarkupGrid. Each item keeps the raw data Radiant sent.
function PosterNode(parent as object, it as object) as object
    c = parent.createChild("ContentNode")
    c.title = AnyStr(it.title)
    if it.poster <> invalid then c.HDPosterUrl = it.poster
    c.addFields({ raw: it, progress: 0.0 })
    if it.dur <> invalid and Num(it.dur) > 0 then c.progress = Num(it.at) / Num(it.dur)
    return c
end function

' Video quality from a release name
function QualityOf(name as string) as string
    n = LCase(name)
    if Instr(1, n, "2160p") > 0 or Instr(1, n, "4k") > 0 or Instr(1, n, "uhd") > 0 then return "4K"
    if Instr(1, n, "1080p") > 0 then return "1080p"
    if Instr(1, n, "720p") > 0 then return "720p"
    if Instr(1, n, "480p") > 0 then return "480p"
    return ""
end function

function ExtOf(name as string) as string
    n = LCase(name)
    i = 0
    for k = Len(n) to 1 step -1
        if Mid(n, k, 1) = "." then
            i = k
            exit for
        end if
    end for
    if i = 0 then return ""
    return Mid(n, i + 1)
end function

'' A pill button: white when focused, glass when not. Both looks are drawn and faded, so the change always shows.
function NewButton(text as string, id as string) as object
    g = CreateObject("roSGNode", "Group")
    g.id = id
    off = g.createChild("Poster")
    off.id = "bgOff"
    off.uri = "pkg:/images/pill_off.9.png"
    onp = g.createChild("Poster")
    onp.id = "bgOn"
    onp.uri = "pkg:/images/pill_on.9.png"
    onp.opacity = 0
    l = g.createChild("Label")
    l.id = "label"
    l.font = Font("SemiBold", 30)
    l.color = Ink().ink
    l.text = text
    l.height = 76
    l.vertAlign = "center"
    w = l.localBoundingRect().width + 84
    if w < 170 then w = 170
    l.width = w
    l.horizAlign = "center"
    off.width = w
    off.height = 76
    onp.width = w
    onp.height = 76
    g.scaleRotateCenter = [w / 2, 38]
    g.addFields({ w: w })
    return g
end function

sub ButtonFocus(b as object, on as boolean)
    ' By position, never findNode: on a real Roku findNode searches the whole screen and hands back the FIRST
    ' button's parts, so every button was recolouring the first one. (NewButton adds: glass, white, text.)
    bgOff = b.getChild(0)
    bgOn = b.getChild(1)
    l = b.getChild(2)
    if on then
        bgOn.opacity = 1
        bgOff.opacity = 0
        l.color = Ink().dark
    else
        bgOn.opacity = 0
        bgOff.opacity = 1
        l.color = Ink().ink
    end if
end sub

sub Say(text as string)
    m.top.getScene().callFunc("toast", { text: text })
end sub

sub Go(screen as string, data as object)
    m.top.getScene().callFunc("navigate", { screen: screen, data: data })
end sub

function IsTrue(v as dynamic) as boolean
    if v = invalid then return false
    t = type(v)
    if t = "Boolean" or t = "roBoolean" then return v
    return false
end function

function Is(v as dynamic, s as string) as boolean
    return AnyStr(v) = s
end function
