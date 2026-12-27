sub init()
    k = Ink()
    m.bd = m.top.findNode("bd")
    m.bd.observeField("loadStatus", "onBd")
    m.kicker = m.top.findNode("kicker")
    m.kicker.font = Font("SemiBold", 26)
    m.kicker.color = k.acc
    m.title = m.top.findNode("title")
    m.title.font = Font("ExtraBold", 96)
    m.title.color = k.ink
    m.genres = m.top.findNode("genres")
    m.genres.font = Font("Medium", 28)
    m.genres.color = k.ink2
    m.overview = m.top.findNode("overview")
    m.overview.font = Font("Regular", 30)
    m.overview.color = k.ink2
    m.cast = m.top.findNode("cast")
    m.cast.font = Font("Regular", 26)
    m.cast.color = k.ink3
    m.status = m.top.findNode("status")
    m.status.font = Font("Medium", 26)
    m.status.color = k.ink3
    m.more = m.top.findNode("moreTitle")
    m.more.font = Font("Bold", 28)
    m.more.color = k.ink2
    m.similar = m.top.findNode("similar")
    m.similar.observeField("rowItemSelected", "onSimilar")
    m.buttons = m.top.findNode("buttons")
    m.btns = []
    m.at = 0
    m.zone = "buttons"
    m.files = invalid
    m.place = 0
    m.sig = ""
    m.top.observeField("focusedChild", "onFocusChange")
end sub

sub onData()
    it = m.top.data
    m.item = it
    m.title.text = UCase(AnyStr(it.title))
    m.overview.text = AnyStr(it.overview)
    m.kicker.text = kickerOf(it, invalid)
    m.genres.visible = false
    m.cast.visible = false
    m.status.text = "Checking your library…"
    if it.backdrop <> invalid then setArt(it.backdrop)
    ' Everything arrives one after another
    i = 0
    for each id in ["kicker", "title", "genres", "overview", "cast", "status"]
        n = m.top.findNode(id)
        n.opacity = 0
        Glide(n, "opacity", 1.0, 0.45, 0.14 + i * 0.07)
        i = i + 1
    end for
    Rise(m.buttons, [96, 790], 36, 0.3)
    if it.id <> invalid and it.type <> invalid then
        Api("GET", "/details/" + AnyStr(it.type) + "/" + AnyStr(it.id), invalid, "onDetails")
        Api("GET", "/similar/" + AnyStr(it.type) + "/" + AnyStr(it.id), invalid, "onSimilarList")
        loadFiles()
    else
        m.files = []
        render()
    end if
end sub

function kickerOf(it as object, d as dynamic) as string
    bits = []
    if Is(it.type, "tv") then bits.push("SERIES") else bits.push("MOVIE")
    bits.push(Year(it))
    if d <> invalid and d.runtime <> invalid and Num(d.runtime) > 0 then bits.push(Mins(Num(d.runtime) * 60))
    if d <> invalid and d.seasons <> invalid and Num(d.seasons) > 0 then
        s = AnyStr(d.seasons) + " SEASONS"
        if Num(d.seasons) = 1 then s = "1 SEASON"
        bits.push(s)
    end if
    if Num(it.rating) > 0 then bits.push("★ " + (Int(Num(it.rating) * 10) / 10).toStr())
    return Join(bits, "  ·  ")
end function

sub onDetails(ev as object)
    r = TakeTask(ev)
    if not Ok(r) then return
    d = r.data
    m.details = d
    m.kicker.text = kickerOf(m.item, d)
    if d.genres <> invalid and d.genres.count() > 0 then
        g = []
        for each x in d.genres
            if type(x) = "roString" or type(x) = "String" then g.push(x)
        end for
        m.genres.text = Join(g, "  /  ")
        m.genres.visible = (g.count() > 0)
    end if
    if AnyStr(m.overview.text) = "" then m.overview.text = AnyStr(d.overview)
    if d.cast <> invalid and d.cast.count() > 0 then
        names = []
        for each c in d.cast
            if names.count() < 5 then names.push(c.name)
        end for
        m.cast.text = "With " + Join(names, ", ")
        m.cast.visible = true
    end if
    if d.backdrop <> invalid and m.item.backdrop = invalid then setArt(d.backdrop)
end sub

' The picture, plus the soft copy behind the frosted shelf
sub setArt(uri as string)
    m.bd.uri = uri
    soft = SoftUrl(uri)
    m.top.findNode("soft").uri = soft
end sub

sub onBd()
    if m.bd.loadStatus = "ready" then m.top.findNode("bdIn").control = "start"
end sub

sub onSimilarList(ev as object)
    r = TakeTask(ev)
    if not Ok(r) or type(r.data) <> "roArray" or r.data.count() = 0 then return
    root = CreateObject("roSGNode", "ContentNode")
    row = root.createChild("ContentNode")
    n = 0
    for each it in r.data
        if it.poster <> invalid and n < 20 then
            PosterNode(row, it)
            n = n + 1
        end if
    end for
    m.similar.content = root
    m.more.visible = true
end sub

sub onSimilar()
    at = m.similar.rowItemSelected
    c = m.similar.content.getChild(0).getChild(at[1])
    if c <> invalid then Go("DetailScreen", c.raw)
end sub

' ---- In your library? ----
sub loadFiles()
    Api("GET", "/files?type=" + AnyStr(m.item.type) + "&id=" + AnyStr(m.item.id), invalid, "onFiles")
end sub

sub onFiles(ev as object)
    r = TakeTask(ev)
    m.files = []
    if Ok(r) and type(r.data) = "roArray" then m.files = r.data
    m.target = invalid
    m.place = 0
    if m.files.count() > 0 then
        m.target = m.files[0]
        ' Coming from Continue watching: that exact episode, from where you stopped
        if m.item.file <> invalid then
            for each f in m.files
                if f.file = m.item.file then m.target = f
            end for
        end if
        Api("GET", "/progress?file=" + UrlEsc(m.target.file), invalid, "onPlace")
    else
        render()
    end if
end sub

sub onPlace(ev as object)
    r = TakeTask(ev)
    m.place = 0
    if Ok(r) then m.place = Num(r.data.at)
    render()
end sub

sub render()
    keep = ""
    if m.btns.count() > 0 then keep = m.btns[m.at].id
    isTv = Is(m.item.type, "tv")
    want = []
    if m.files <> invalid and m.files.count() > 0 then
        what = ""
        if isTv then what = " " + Left(AnyStr(m.target.label), 6)
        if m.place > 60 then
            want.push(["Resume" + what, "resume", "play"])
            if not isTv then want.push(["Play from start", "start", "restart"])
        else
            want.push(["Play" + what, "start", "play"])
        end if
        if isTv then want.push(["Episodes (" + m.files.count().toStr() + ")", "episodes", "episodes"])
    end if
    if m.global.torbox then want.push(["Stream from TorBox", "torbox", "bolt"])
    sig = ""
    for each w in want
        sig = sig + w[0] + "|"
    end for
    ' Coming back to this page with the same buttons: leave them as they are, or the lit one blinks
    if sig <> m.sig then
        m.sig = sig
        while m.buttons.getChildCount() > 0
            m.buttons.removeChildIndex(0)
        end while
        m.btns = []
        x = 0
        for each w in want
            b = NewButton(w[0], w[1], w[2])
            m.btns.push(b)
            b.translation = [x, 0]
            x = x + b.w + 22
            m.buttons.appendChild(b)
        end for
        m.at = 0
        for i = 0 to m.btns.count() - 1
            if m.btns[i].id = keep then m.at = i
        end for
    end if
    if m.files <> invalid and m.files.count() > 0 then
        s = "In your library"
        q = AnyStr(m.target.quality)
        if q <> "" then s = s + "  ·  " + q
        if m.place > 60 and not isTv then s = s + "  ·  " + Mins(m.place) + " watched"
        if isTv and m.place > 60 then s = s + "  ·  " + AnyStr(m.target.label)
        m.status.text = s
    else if m.global.torbox then
        m.status.text = "Not in the library yet. TorBox may have it ready to stream."
    else
        m.status.text = "Not in the library yet."
    end if
    focusZone("buttons")
end sub

sub focusZone(z as string)
    m.zone = z
    for i = 0 to m.btns.count() - 1
        ButtonFocus(m.btns[i], z = "buttons" and i = m.at)
    end for
    if z = "buttons" then
        if m.btns.count() > 0 then m.btns[m.at].setFocus(true) else m.top.setFocus(true)
    else
        m.similar.setFocus(true)
    end if
end sub

sub slide(up as boolean)
    s = m.top.findNode("slideTo")
    now = m.top.findNode("page").translation
    if up then s.keyValue = [now, [0, -470]] else s.keyValue = [now, [0, 0]]
    m.top.findNode("slide").control = "start"
end sub

sub onFocusChange()
    if m.top.hasFocus() then
        if m.zone = "similar" then
            m.similar.setFocus(true)
        else if m.btns.count() > 0 then
            m.btns[m.at].setFocus(true)
        end if
    end if
end sub

sub onResumed()
    if m.item <> invalid and m.item.id <> invalid then loadFiles()
end sub

sub act(id as string)
    it = m.item
    if id = "start" or id = "resume" then
        idx = 0
        for i = 0 to m.files.count() - 1
            if m.files[i].file = m.target.file then idx = i
        end for
        from = 0
        if id = "resume" then from = m.place
        Go("PlayerScreen", { file: m.target.file, label: AnyStr(m.target.label), title: AnyStr(it.title), id: it.id, type: it.type, poster: it.poster, resume: from, queue: m.files, index: idx })
    else if id = "episodes" then
        Go("ListScreen", { mode: "episodes", item: it, files: m.files, current: m.target.file })
    else if id = "torbox" then
        Go("ListScreen", { mode: "torbox", item: it })
    end if
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if not press then return false
    if m.zone = "buttons" then
        if key = "left" and m.at > 0 then
            m.at = m.at - 1
            focusZone("buttons")
            return true
        else if key = "right" and m.at < m.btns.count() - 1 then
            m.at = m.at + 1
            focusZone("buttons")
            return true
        else if key = "down" and m.similar.content <> invalid then
            slide(true)
            focusZone("similar")
            return true
        else if key = "OK" and m.btns.count() > 0 then
            act(m.btns[m.at].id)
            return true
        end if
    else if m.zone = "similar" then
        if key = "up" then
            slide(false)
            focusZone("buttons")
            return true
        end if
    end if
    return false
end function
