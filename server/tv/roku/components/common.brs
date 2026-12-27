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

' ---- Motion ----
' Every animated node needs a name of its own
function NewId() as string
    ' Unique across the whole app: an animation finds its node by name, and two screens must not share one
    if m.idBase = invalid then
        m.idBase = "rx" + (Rnd(999999999)).toStr() + "_"
        m.ids = 0
    end if
    m.ids = m.ids + 1
    return m.idBase + m.ids.toStr()
end function

' Glide one field of a node (opacity, translation, scale) from where it is now to target
sub Glide(node as object, field as string, target as dynamic, dur = 0.25 as float, delay = 0.0 as float, ease = "outCubic" as string)
    if node.id = "" then node.id = NewId()
    if m.glides = invalid then m.glides = {}
    key = node.id + "." + field
    a = m.glides[key]
    if a = invalid then
        if m.glides.count() > 160 then GlideClear()
        a = m.top.createChild("Animation")
        kind = "FloatFieldInterpolator"
        if type(target) = "roArray" then kind = "Vector2DFieldInterpolator"
        p = a.createChild(kind)
        p.key = [0.0, 1.0]
        p.fieldToInterp = key
        m.glides[key] = a
    end if
    a.control = "stop"
    a.getChild(0).keyValue = [node.getField(field), target]
    a.duration = dur
    a.delay = delay
    a.easeFunction = ease
    a.control = "start"
end sub

sub GlideClear()
    for each key in m.glides
        a = m.glides[key]
        a.control = "finish"
        m.top.removeChild(a)
    end for
    m.glides = {}
end sub

' Fade in while rising into place
sub Rise(node as object, rest as object, dist = 28 as float, delay = 0.0 as float, dur = 0.42 as float)
    node.opacity = 0
    node.translation = [rest[0], rest[1] + dist]
    Glide(node, "opacity", 1.0, dur, delay)
    Glide(node, "translation", rest, dur, delay, "outQuart")
end sub

' A picture for blurred backgrounds: a small file is enough, it gets loaded tiny and stretched
function SoftUrl(u as dynamic) as string
    s = AnyStr(u)
    mark = "image.tmdb.org/t/p/"
    i = Instr(1, s, mark)
    if i > 0 then
        j = i + Len(mark)
        slash = Instr(j, s, "/")
        if slash > 0 then s = Left(s, j - 1) + "w300" + Mid(s, slash)
    end if
    return s
end function

' ---- Glass buttons ----
' A pill: see-through glass, solid white with a glow when it's the one you're on.
' Parts are reached by position, never findNode: on a real Roku findNode searches the whole screen
' and hands back the first button's parts.
'   button: [0] glow  [1] body: [0] glass  [1] white  [2] text  [3] icon  [4] arrow
function NewButton(text as string, id as string, icon = "" as string, trail = "" as string, bare = false as boolean) as object
    g = CreateObject("roSGNode", "Group")
    g.id = id
    g.addFields({ w: 0.0, icon: icon, trail: trail, bare: bare })
    glow = g.createChild("Poster")
    glow.id = NewId()
    glow.uri = "pkg:/images/glow.9.png"
    glow.opacity = 0
    body = g.createChild("Group")
    body.id = NewId()
    off = body.createChild("Poster")
    off.id = NewId()
    off.uri = "pkg:/images/pill_off.9.png"
    if bare then off.opacity = 0
    onp = body.createChild("Poster")
    onp.id = NewId()
    onp.uri = "pkg:/images/pill_on.9.png"
    onp.opacity = 0
    l = body.createChild("Label")
    l.font = Font("SemiBold", 29)
    l.color = Ink().ink
    l.height = 76
    l.vertAlign = "center"
    for each name in [icon, trail]
        p = body.createChild("Poster")
        p.width = 32
        p.height = 32
        if name <> "" then p.uri = "pkg:/images/i_" + name + ".png" else p.visible = false
    end for
    SetButtonText(g, text)
    return g
end function

' A round glass button with one icon (the player's controls)
function NewRound(id as string, icon as string, size as integer) as object
    g = CreateObject("roSGNode", "Group")
    g.id = id
    g.addFields({ w: size, icon: icon, trail: "", bare: false })
    glow = g.createChild("Poster")
    glow.id = NewId()
    glow.uri = "pkg:/images/glow_round.png"
    glow.translation = [-30, -30]
    glow.width = size + 60
    glow.height = size + 60
    glow.opacity = 0
    body = g.createChild("Group")
    body.id = NewId()
    for each name in ["circle_off", "circle_on"]
        p = body.createChild("Poster")
        p.id = NewId()
        p.uri = "pkg:/images/" + name + ".png"
        p.width = size
        p.height = size
        if name = "circle_on" then p.opacity = 0
    end for
    body.createChild("Label")
    pic = Int(size * 0.5)
    ic = body.createChild("Poster")
    ic.uri = "pkg:/images/i_" + icon + ".png"
    ic.width = pic
    ic.height = pic
    ic.translation = [(size - pic) / 2, (size - pic) / 2]
    none = body.createChild("Poster")
    none.visible = false
    return g
end function

sub SetButtonText(b as object, text as string)
    body = b.getChild(1)
    l = body.getChild(2)
    l.width = 0
    l.text = text
    tw = l.localBoundingRect().width + 4
    inner = tw
    if b.icon <> "" then inner = inner + 44
    if b.trail <> "" then inner = inner + 40
    w = inner + 72
    if w < 150 then w = 150
    x = (w - inner) / 2
    if b.icon <> "" then
        body.getChild(3).translation = [x, 22]
        x = x + 44
    end if
    l.translation = [x, 0]
    l.width = tw
    if b.trail <> "" then body.getChild(4).translation = [x + tw + 8, 23]
    body.getChild(0).width = w
    body.getChild(0).height = 76
    body.getChild(1).width = w
    body.getChild(1).height = 76
    glow = b.getChild(0)
    glow.translation = [-30, -30]
    glow.width = w + 60
    glow.height = 136
    b.w = w
end sub

sub ButtonFocus(b as object, on as boolean, instant = false as boolean)
    glow = b.getChild(0)
    body = b.getChild(1)
    off = body.getChild(0)
    onp = body.getChild(1)
    l = body.getChild(2)
    glowTo = 0.0
    onTo = 0.0
    offTo = 1.0
    if b.bare then offTo = 0.0
    lift = [0.0, 0.0]
    color = Ink().ink
    tint = "0xFFFFFFFF"
    if on then
        glowTo = 1.0
        onTo = 1.0
        offTo = 0.0
        lift = [0.0, -4.0]
        color = Ink().dark
        tint = Ink().dark
    end if
    l.color = color
    body.getChild(3).blendColor = tint
    body.getChild(4).blendColor = tint
    if instant or b.getParent() = invalid then
        glow.opacity = glowTo
        onp.opacity = onTo
        off.opacity = offTo
        body.translation = lift
    else
        Glide(glow, "opacity", glowTo, 0.22)
        Glide(onp, "opacity", onTo, 0.16)
        Glide(off, "opacity", offTo, 0.16)
        Glide(body, "translation", lift, 0.22, 0.0, "outQuart")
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
