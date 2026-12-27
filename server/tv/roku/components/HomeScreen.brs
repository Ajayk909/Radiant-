sub init()
    k = Ink()
    m.bdA = m.top.findNode("bdA")
    m.bdB = m.top.findNode("bdB")
    m.bdA.observeField("loadStatus", "onBackdropLoaded")
    m.bdB.observeField("loadStatus", "onBackdropLoaded")
    m.front = invalid
    m.soft = m.top.findNode("soft")
    m.soft.observeField("loadStatus", "onSoft")
    m.wantUri = ""
    m.bdCache = {}

    m.top.findNode("brand").font = Font("ExtraBold", 30)
    m.top.findNode("brand").color = k.ink
    m.kicker = m.top.findNode("kicker")
    m.kicker.font = Font("SemiBold", 26)
    m.kicker.color = k.acc
    m.heroTitle = m.top.findNode("heroTitle")
    m.heroTitle.font = Font("ExtraBold", 84)
    m.heroTitle.color = k.ink
    m.meta = m.top.findNode("meta")
    m.meta.font = Font("Medium", 30)
    m.meta.color = k.ink2
    m.overview = m.top.findNode("overview")
    m.overview.font = Font("Regular", 30)
    m.overview.color = k.ink2
    m.loading = m.top.findNode("loading")
    m.loading.font = Font("Medium", 30)
    m.loading.color = k.ink3

    m.rows = m.top.findNode("rows")
    m.rows.rowLabelFont = Font("Bold", 28)
    m.rows.rowLabelColor = k.ink2
    m.rows.observeField("rowItemFocused", "onItemFocused")
    m.rows.observeField("rowItemSelected", "onItemSelected")

    ' Search and Sign out, top right
    m.nav = m.top.findNode("nav")
    m.navBtns = [NewButton("Search", "search", "search", "", true), NewButton("Sign out", "signout", "signout", "", true)]
    x = 1812
    for i = m.navBtns.count() - 1 to 0 step -1
        b = m.navBtns[i]
        x = x - b.w
        b.translation = [x, 46]
        m.nav.appendChild(b)
        x = x - 8
    end for
    ' One glass capsule holds them both
    navBg = m.top.findNode("navBg")
    navBg.translation = [x - 4, 34]
    navBg.width = 1824 - x + 4
    m.navAt = 0
    m.inNav = false

    m.top.findNode("bdTimer").observeField("fire", "loadBackdrop")
    m.top.findNode("giveUp").observeField("fire", "build")
    m.signOutArmed = false
    m.top.findNode("signOutWindow").observeField("fire", "disarm")
    m.top.observeField("focusedChild", "onFocusChange")

    m.parts = {}
    m.order = [
        ["continue", "CONTINUE WATCHING", "/profile"],
        ["libmovies", "RECENTLY ADDED", "/library/movies"],
        ["libtv", "YOUR SHOWS", "/library/tv"],
        ["trending", "TRENDING NOW", "/trending"],
        ["movies", "POPULAR MOVIES", "/discover/movies"],
        ["tv", "POPULAR SHOWS", "/discover/tv"],
        ["anime", "ANIME", "/discover/tv?keywords=210024"]
    ]
    m.waiting = m.order.count()
    m.built = false
    for each o in m.order
        Api("GET", o[2], invalid, "onPart", o[0])
    end for
    m.top.findNode("giveUp").control = "start"
end sub

sub onPart(ev as object)
    r = TakeTask(ev)
    tag = r.tag
    items = []
    if Ok(r) then
        if tag = "continue" then
            if r.data.continue <> invalid then items = r.data.continue
        else if type(r.data) = "roArray" then
            items = r.data
        end if
    end if
    if tag = "libmovies" or tag = "libtv" then
        have = []
        for each it in items
            if it.poster <> invalid and (tag = "libtv" or Num(it.have) > 0) then have.push(it)
        end for
        have.SortBy("added", "r")
        items = have
    end if
    m.parts[tag] = items
    m.waiting = m.waiting - 1
    if m.built then
        if tag = "continue" then rebuild()
    else if m.waiting <= 0 then
        build()
    end if
end sub

function makeContent() as object
    root = CreateObject("roSGNode", "ContentNode")
    m.kickers = []
    for each o in m.order
        items = m.parts[o[0]]
        if items <> invalid and items.count() > 0 then
            row = root.createChild("ContentNode")
            row.title = o[1]
            n = 0
            for each it in items
                if it.poster <> invalid then
                    PosterNode(row, it)
                    n = n + 1
                end if
                if n >= 40 then exit for
            end for
            m.kickers.push(o[1])
        end if
    end for
    return root
end function

sub build()
    if m.built then return
    m.built = true
    m.top.findNode("giveUp").control = "stop"
    content = makeContent()
    m.loading.visible = (content.getChildCount() = 0)
    if content.getChildCount() = 0 then
        m.loading.text = "Nothing to show yet. Is Radiant set up?"
        return
    end if
    m.rows.content = content
    m.rows.setFocus(true)
    Rise(m.top.findNode("rowsClip"), [0, 590], 70, 0.1, 0.55)
    first = content.getChild(0).getChild(0)
    if first <> invalid then setHero(first.raw, m.kickers[0])
end sub

' After coming back from a title or the player: refresh Continue watching, keep your place
sub rebuild()
    at = m.rows.rowItemFocused
    m.rows.content = makeContent()
    if at <> invalid and at.count() = 2 then m.rows.jumpToRowItem = at
end sub

sub onResumed()
    if m.built then Api("GET", "/profile", invalid, "onPart", "continue")
end sub

sub onFocusChange()
    if m.top.hasFocus() then
        if m.inNav then
            m.navBtns[m.navAt].setFocus(true)
        else
            m.rows.setFocus(true)
        end if
    end if
end sub

sub onItemFocused()
    at = m.rows.rowItemFocused
    if at = invalid or at.count() < 2 or m.rows.content = invalid then return
    row = m.rows.content.getChild(at[0])
    if row = invalid then return
    c = row.getChild(at[1])
    if c <> invalid then setHero(c.raw, m.kickers[at[0]])
end sub

sub onItemSelected()
    at = m.rows.rowItemSelected
    row = m.rows.content.getChild(at[0])
    c = row.getChild(at[1])
    if c <> invalid then Go("DetailScreen", c.raw)
end sub

sub setHero(it as object, kicker as string)
    if it = invalid then return
    m.hero = it
    m.kicker.text = kicker
    m.heroTitle.text = UCase(AnyStr(it.title))
    bits = []
    if it.file <> invalid then
        bits.push(it.label)
        if Num(it.dur) > 0 then bits.push(Mins(Num(it.dur) - Num(it.at)) + " left")
    else
        bits.push(Year(it))
        if Is(it.type, "tv") then bits.push("Series") else bits.push("Movie")
        if Num(it.rating) > 0 then bits.push("★ " + (Int(Num(it.rating) * 10) / 10).toStr())
        if it.quality <> invalid then bits.push(it.quality)
        if it.total <> invalid and Is(it.type, "tv") and Num(it.total) > 0 then bits.push(AnyStr(it.have) + " of " + AnyStr(it.total) + " episodes")
    end if
    m.meta.text = Join(bits, "  ·  ")
    m.overview.text = AnyStr(it.overview)
    m.top.findNode("textIn").control = "start"
    t = m.top.findNode("bdTimer")
    t.control = "stop"
    t.control = "start"
end sub

' The backdrop waits a moment, so scrolling fast doesn't load every picture
sub loadBackdrop()
    it = m.hero
    if it = invalid then return
    if it.backdrop <> invalid and it.backdrop <> "" then
        showBackdrop(it.backdrop)
    else if it.id <> invalid and it.type <> invalid then
        key = AnyStr(it.type) + ":" + AnyStr(it.id)
        if m.bdCache.doesExist(key) then
            if m.bdCache[key] <> "" then showBackdrop(m.bdCache[key])
        else
            Api("GET", "/details/" + AnyStr(it.type) + "/" + AnyStr(it.id), invalid, "onDetails", key)
        end if
    end if
end sub

sub onDetails(ev as object)
    r = TakeTask(ev)
    u = ""
    if Ok(r) and r.data.backdrop <> invalid then u = r.data.backdrop
    m.bdCache[r.tag] = u
    if m.hero <> invalid and AnyStr(m.hero.type) + ":" + AnyStr(m.hero.id) = r.tag and u <> "" then showBackdrop(u)
end sub

sub showBackdrop(uri as string)
    if uri = m.wantUri then return
    m.wantUri = uri
    nxt = m.bdA
    if m.front <> invalid and m.front.isSameNode(m.bdA) then nxt = m.bdB
    nxt.opacity = 0
    nxt.uri = uri
    m.soft.uri = SoftUrl(uri)
    if nxt.loadStatus = "ready" then crossfade(nxt)
end sub

sub onSoft()
    if m.soft.loadStatus = "ready" then
        m.soft.opacity = 0.35
        Glide(m.soft, "opacity", 1.0, 0.7)
    end if
end sub

sub onBackdropLoaded(ev as object)
    p = ev.getRoSGNode()
    if p.loadStatus = "ready" and p.uri = m.wantUri then crossfade(p)
end sub

sub crossfade(p as object)
    if m.front <> invalid and m.front.isSameNode(p) then return
    fade = m.top.findNode("fade")
    fade.control = "stop"
    m.top.findNode("fadeIn").fieldToInterp = p.id + ".opacity"
    m.top.findNode("settle").fieldToInterp = p.id + ".scale"
    out = m.top.findNode("fadeOut")
    if m.front <> invalid then
        out.fieldToInterp = m.front.id + ".opacity"
        out.keyValue = [m.front.opacity, 0]
    else
        other = m.bdB
        if p.isSameNode(m.bdB) then other = m.bdA
        out.fieldToInterp = other.id + ".opacity"
        out.keyValue = [0, 0]
    end if
    m.front = p
    fade.control = "start"
end sub

sub disarm()
    m.signOutArmed = false
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if not press then return false
    if m.inNav then
        if key = "down" or key = "back" then
            m.inNav = false
            ButtonFocus(m.navBtns[m.navAt], false)
            m.rows.setFocus(true)
            return true
        else if key = "left" or key = "right" then
            ButtonFocus(m.navBtns[m.navAt], false)
            if key = "left" and m.navAt > 0 then m.navAt = m.navAt - 1
            if key = "right" and m.navAt < m.navBtns.count() - 1 then m.navAt = m.navAt + 1
            ButtonFocus(m.navBtns[m.navAt], true)
            m.navBtns[m.navAt].setFocus(true)
            return true
        else if key = "OK" then
            id = m.navBtns[m.navAt].id
            if id = "search" then
                Go("SearchScreen", {})
            else if id = "signout" then
                if m.signOutArmed then
                    m.top.getScene().callFunc("signedOut", {})
                else
                    m.signOutArmed = true
                    m.top.findNode("signOutWindow").control = "start"
                    Say("Press OK again to sign this TV out.")
                end if
            end if
            return true
        end if
        return false
    end if
    ' Up from the first row, or Left from the first poster, reaches Search and Sign out
    at = m.rows.rowItemFocused
    edge = (key = "up") or (key = "left" and at <> invalid and at.count() = 2 and at[1] = 0)
    if edge then
        m.inNav = true
        m.navAt = 0
        ButtonFocus(m.navBtns[0], true)
        m.navBtns[0].setFocus(true)
        return true
    end if
    if key = "options" or key = "replay" then
        Go("SearchScreen", {})
        return true
    end if
    return false
end function
