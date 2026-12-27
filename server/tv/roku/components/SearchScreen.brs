sub init()
    k = Ink()
    h = m.top.findNode("heading")
    h.font = Font("ExtraBold", 60)
    h.color = k.ink
    m.status = m.top.findNode("status")
    m.status.font = Font("Bold", 28)
    m.status.color = k.ink2
    m.kb = m.top.findNode("kb")
    m.kb.observeField("text", "onType")
    m.kb.keyColor = "0xFFFFFFFF"
    m.kb.focusedKeyColor = Ink().dark
    m.kb.focusBitmapUri = "pkg:/images/key_focus.9.png"
    m.gridBox = m.top.findNode("gridBox")
    m.amb = m.top.findNode("amb")
    m.amb.observeField("loadStatus", "onAmb")
    m.grid = m.top.findNode("grid")
    m.grid.observeField("itemSelected", "onPick")
    m.grid.observeField("itemFocused", "onGridFocus")
    m.wait = m.top.findNode("wait")
    m.wait.observeField("fire", "search")
    m.zone = "kb"
    m.asked = ""
    m.top.observeField("focusedChild", "onFocusChange")
    m.status.text = "TRENDING NOW"
    m.lib = []
    Api("GET", "/trending", invalid, "onResults", "")
    ' Your own titles match as you type (the catalogue search only matches whole words)
    Api("GET", "/library/movies", invalid, "onLib")
    Api("GET", "/library/tv", invalid, "onLib")
end sub

sub onLib(ev as object)
    r = TakeTask(ev)
    if Ok(r) and type(r.data) = "roArray" then
        for each it in r.data
            if it.poster <> invalid then m.lib.push(it)
        end for
    end if
end sub

function libMatches(q as string) as object
    out = []
    n = LCase(q)
    for each it in m.lib
        if Instr(1, LCase(AnyStr(it.title)), n) > 0 then out.push(it)
        if out.count() >= 15 then exit for
    end for
    return out
end function

sub onFocusChange()
    if m.top.hasFocus() then
        if m.zone = "grid" then m.grid.setFocus(true) else m.kb.setFocus(true)
    end if
end sub

sub onType()
    m.wait.control = "stop"
    m.wait.control = "start"
end sub

sub search()
    q = m.kb.text.trim()
    if q = m.asked then return
    m.asked = q
    if Len(q) < 2 then
        m.status.text = "TRENDING NOW"
        Api("GET", "/trending", invalid, "onResults", "")
        return
    end if
    m.status.text = "Looking for “" + q + "”…"
    Api("GET", "/search?q=" + UrlEsc(q), invalid, "onResults", q)
end sub

sub onResults(ev as object)
    r = TakeTask(ev)
    if r.tag <> m.asked then return
    root = CreateObject("roSGNode", "ContentNode")
    n = 0
    seen = {}
    found = []
    if r.tag <> "" then found.append(libMatches(r.tag))
    if Ok(r) and type(r.data) = "roArray" then found.append(r.data)
    for each it in found
        key = AnyStr(it.type) + ":" + AnyStr(it.id)
        if it.poster <> invalid and n < 30 and not seen.doesExist(key) then
            seen[key] = true
            PosterNode(root, it)
            n = n + 1
        end if
    end for
    m.grid.content = root
    if n > 0 then
        Rise(m.gridBox, [0, 0], 40)
        light(root.getChild(0))
    end if
    if r.tag <> "" then
        if n = 0 then
            m.status.text = "Nothing found for “" + r.tag + "”"
        else
            m.status.text = UCase(n.toStr() + " results for “" + r.tag + "”")
        end if
    end if
end sub

' The room takes the colours of the title you're on
sub light(c as object)
    if c = invalid then return
    it = c.raw
    art = AnyStr(it.backdrop)
    if art = "" then art = AnyStr(it.poster)
    art = SoftUrl(art)
    if art <> "" and art <> AnyStr(m.amb.uri) then
        m.amb.opacity = 0
        m.amb.uri = art
    end if
end sub

sub onAmb()
    if m.amb.loadStatus = "ready" then Glide(m.amb, "opacity", 1.0, 0.6)
end sub

sub onGridFocus()
    if m.grid.content <> invalid then light(m.grid.content.getChild(m.grid.itemFocused))
end sub

sub onPick()
    c = m.grid.content.getChild(m.grid.itemSelected)
    if c <> invalid then Go("DetailScreen", c.raw)
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if not press then return false
    if key = "right" and m.zone = "kb" and m.grid.content <> invalid and m.grid.content.getChildCount() > 0 then
        m.zone = "grid"
        m.grid.setFocus(true)
        return true
    else if key = "left" and m.zone = "grid" then
        m.zone = "kb"
        m.kb.setFocus(true)
        return true
    end if
    return false
end function
