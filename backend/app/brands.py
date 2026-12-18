"""The clothing brands we follow. Each runs its shop on Shopify, which lists every product with its
price and, when marked down, its original ("compare at") price at /products.json. Their robots.txt
allows reading it, and their prices are in rupees. To add a brand, add it here: slugs are page
addresses, so never change one."""

from __future__ import annotations

import re
from dataclasses import dataclass

SECTIONS = ("women", "men", "kids")

W, M, K = "women", "men", "kids"


@dataclass(frozen=True)
class Brand:
    slug: str
    name: str
    domain: str
    sections: tuple[str, ...]  # who it dresses, from SECTIONS; the first is where an unmarked product goes

    @property
    def url(self) -> str:
        return f"https://{self.domain}"

    @property
    def kind(self) -> str:
        """ "designer" for designer and luxury labels, "everyday" for the rest: a filter on the site."""
        return "designer" if self.slug in DESIGNER else "everyday"


BRANDS: tuple[Brand, ...] = (
    # The big high-street names
    Brand("gul-ahmed", "Gul Ahmed", "www.gulahmedshop.com", (W, M, K)),
    Brand("junaid-jamshed", "J.", "www.junaidjamshed.com", (W, M, K)),
    Brand("alkaram", "Alkaram Studio", "www.alkaramstudio.com", (W, M)),
    Brand("limelight", "Limelight", "www.limelight.pk", (W, K)),
    Brand("outfitters", "Outfitters", "outfitters.com.pk", (W, M, K)),
    Brand("nishat-linen", "Nishat Linen", "www.nishatlinen.com", (W, M)),
    Brand("zellbury", "Zellbury", "zellbury.com", (W, M, K)),
    Brand("bonanza-satrangi", "Bonanza Satrangi", "bonanzasatrangi.com", (W, M)),
    Brand("breakout", "Breakout", "breakout.com.pk", (W, M, K)),
    Brand("ethnic", "Ethnic", "pk.ethnc.com", (W, M, K)),
    Brand("generation", "Generation", "generation.com.pk", (W,)),
    Brand("beechtree", "Beechtree", "beechtree.pk", (W, K)),
    Brand("edenrobe", "Edenrobe", "edenrobe.com", (W, M, K)),
    Brand("saya", "Saya", "saya.pk", (W, M, K)),
    Brand("cross-stitch", "Cross Stitch", "crossstitch.pk", (W,)),
    Brand("chinyere", "Chinyere", "chinyere.pk", (W,)),
    Brand("zeen", "Zeen", "zeenwoman.com", (W,)),
    Brand("engine", "Engine", "engine.com.pk", (W, M, K)),
    Brand("cougar", "Cougar", "www.cougar.com.pk", (W, M, K)),
    Brand("almirah", "Almirah", "almirah.com.pk", (W, M, K)),
    Brand("mtj", "MTJ", "mtjonline.com", (M, W, K)),
    Brand("bin-saeed", "Bin Saeed", "binsaeedfabric.com", (W,)),
    Brand("minnie-minors", "Minnie Minors", "minnieminors.com", (K,)),
    Brand("firdous", "Firdous", "firdouscloth.com", (W,)),
    Brand("bin-ilyas", "Bin Ilyas", "binilyas.com", (W,)),
    Brand("gulljee", "Gulljee", "gulljee.com", (W,)),
    Brand("roheenaz", "Roheenaz", "roheenaz.com", (W,)),
    Brand("puri", "Puri", "purifabrics.com", (W,)),
    Brand("aabyaan", "Aabyaan", "aabyaan.com", (W,)),
    Brand("khas", "Khas", "khasstores.com", (W,)),
    Brand("dynasty", "Dynasty", "dynastyfabrics.com", (W,)),
    Brand("jacquard", "Jacquard", "jacquard.pk", (W,)),
    Brand("chenone", "ChenOne", "chenone.com", (W, M, K)),
    Brand("sohaye", "Sohaye", "sohaye.com", (W, K)),
    Brand("ochre", "Ochre", "ochre.pk", (W, K)),
    Brand("lawrencepur", "Lawrencepur", "lawrencepur.com", (M, W)),
    Brand("cocobee", "Cocobee", "cocobee.com.pk", (K,)),
    Brand("rollover", "Rollover", "rollover.com.pk", (K,)),
    # Designer and luxury labels
    Brand("maria-b", "Maria B", "www.mariab.pk", (W, K)),
    Brand("sana-safinaz", "Sana Safinaz", "sanasafinaz.com", (W,)),
    Brand("asim-jofa", "Asim Jofa", "asimjofa.com", (W,)),
    Brand("baroque", "Baroque", "baroque.pk", (W,)),
    Brand("so-kamal", "So Kamal", "sokamal.com", (W,)),
    Brand("elan", "Elan", "elan.pk", (W,)),
    Brand("zara-shahjahan", "Zara Shahjahan", "zarashahjahan.com", (W,)),
    Brand("faiza-saqlain", "Faiza Saqlain", "faizasaqlain.pk", (W,)),
    Brand("hussain-rehar", "Hussain Rehar", "hussainrehar.com", (W,)),
    Brand("sadaf-fawad-khan", "Sadaf Fawad Khan", "sadaffawadkhan.com", (W,)),
    Brand("afrozeh", "Afrozeh", "afrozeh.com", (W,)),
    Brand("sobia-nazir", "Sobia Nazir", "sobianazir.net", (W,)),
    Brand("republic-womenswear", "Republic Womenswear", "republicwomenswear.com", (W,)),
    Brand("kross-kulture", "Kross Kulture", "www.krosskulture.com", (W,)),
    Brand("nureh", "Nureh", "nureh.pk", (W,)),
    Brand("iznik", "Iznik", "iznikfashions.com", (W,)),
    Brand("mohagni", "Mohagni", "mohagni.com", (W,)),
    Brand("zaha", "Zaha", "zaha.pk", (W,)),
    Brand("gulaal", "Gulaal", "gulaal.pk", (W,)),
    Brand("rang-rasiya", "Rang Rasiya", "rangrasiya.com.pk", (W,)),
    Brand("amir-adnan", "Amir Adnan", "amiradnan.com", (M, W)),
    Brand("ismail-farid", "Ismail Farid", "ismailfarid.com", (M,)),
    Brand("agha-noor", "Agha Noor", "pk.aghanoorofficial.com", (W,)),
    Brand("jazmin", "Jazmin", "jazmin.pk", (W,)),
    Brand("ammara-khan", "Ammara Khan", "ammarakhan.com", (W,)),
    Brand("qalamkar", "Qalamkar", "qalamkar.com.pk", (W, M)),
    Brand("saira-rizwan", "Saira Rizwan", "sairarizwan.pk", (W,)),
    Brand("kanwal-malik", "Kanwal Malik", "kanwalmalik.com", (W,)),
    Brand("emaan-adeel", "Emaan Adeel", "emaanadeel.com", (W,)),
    Brand("xenia", "Xenia", "xeniaformals.com", (W,)),
    Brand("vanya", "Vanya", "vanya.pk", (W,)),
    Brand("maryum-n-maria", "Maryum N Maria", "maryumnmaria.com", (W,)),
    Brand("shiza-hassan", "Shiza Hassan", "shizahassan.com", (W,)),
    Brand("asifa-nabeel", "Asifa & Nabeel", "asifaandnabeel.com", (W,)),
    Brand("akbar-aslam", "Akbar Aslam", "akbaraslam.com", (W,)),
    Brand("wardha-saleem", "Wardha Saleem", "wardhasaleem.com", (W,)),
    Brand("taana-baana", "Taana Baana", "taanabaana.pk", (W,)),
    Brand("sana-abbas", "Sana Abbas", "sanaabbas.com", (W,)),
    Brand("sable-vogue", "Sable Vogue", "sablevogue.com", (W,)),
    Brand("yahsir-waheed", "Yahsir Waheed", "yahsirwaheed.com", (W,)),
    Brand("republic-omar-farooq", "Republic by Omar Farooq", "republicbyomarfarooq.com", (M,)),
    Brand("bareeze-man", "Bareeze Man", "bareezeman.com", (M,)),
    # Mostly online
    Brand("lulusar", "Lulusar", "lulusar.com", (W,)),
    Brand("ego", "Ego", "wearego.com", (W,)),
    Brand("mausummery", "Mausummery", "mausummery.com", (W,)),
    Brand("motifz", "Motifz", "motifz.com.pk", (W,)),
    Brand("wasli", "Wasli", "wearwasli.com", (W,)),
    Brand("sitara-studio", "Sitara Studio", "sitarastudio.pk", (W, M)),
    Brand("daigen-co", "Daigen & Co.", "daigenco.com", (M, W)),
    Brand("nakoosh", "Nakoosh", "nakoosh.com", (W,)),
    Brand("shahzeb-saeed", "Shahzeb Saeed", "shahzebsaeed.com", (W,)),
    Brand("vestir-de", "Vestir De", "vestirde.com", (W,)),
    Brand("sprinkles", "Sprinkles", "www.sprinkles.pk", (W, K)),
    Brand("wearable-outfit", "Wearable Outfit", "wearableoutfit.com", (M,)),
    Brand("ismails-clothing", "Ismail's Clothing", "ismailsclothing.com", (M, W, K)),
    # Menswear
    Brand("diners", "Diners", "diners.com.pk", (M, W)),
    Brand("charcoal", "Charcoal", "charcoal.com.pk", (M,)),
    Brand("cambridge", "Cambridge", "thecambridgeshop.com", (M,)),
    Brand("chester-bernard", "Chester Bernard", "chesterbernard.com", (M,)),
    Brand("monark", "Monark", "monark.com.pk", (M,)),
    Brand("uniworth", "Uniworth", "uniworthshop.com", (M,)),
    Brand("royal-tag", "Royal Tag", "royaltag.com.pk", (M,)),
    Brand("furor", "Furor", "furorjeans.com", (M,)),
    Brand("focus", "Focus", "focusclothing.pk", (M,)),
    Brand("oxford", "Oxford", "oxford.com.pk", (M,)),
    Brand("hang-ten", "Hang Ten", "hangten.com.pk", (M, W)),
    Brand("mendeez", "Mendeez", "mendeez.com", (M,)),
    Brand("ivar", "Ivar", "ivarclothing.com", (M,)),
)

# Designer and luxury labels: the rest are everyday high-street and online brands.
DESIGNER = frozenset({
    "maria-b", "sana-safinaz", "asim-jofa", "baroque", "so-kamal", "elan", "zara-shahjahan", "faiza-saqlain",
    "hussain-rehar", "sadaf-fawad-khan", "afrozeh", "sobia-nazir", "republic-womenswear", "kross-kulture", "nureh",
    "iznik", "mohagni", "zaha", "gulaal", "rang-rasiya", "amir-adnan", "ismail-farid",
    "agha-noor", "jazmin", "ammara-khan", "qalamkar", "saira-rizwan", "kanwal-malik", "emaan-adeel", "xenia", "vanya",
    "maryum-n-maria", "shiza-hassan", "asifa-nabeel", "akbar-aslam", "wardha-saleem", "taana-baana", "sana-abbas",
    "sable-vogue", "yahsir-waheed", "republic-omar-farooq", "bareeze-man",
})

BY_SLUG = {b.slug: b for b in BRANDS}


@dataclass(frozen=True)
class Elsewhere:
    """A brand whose shop we can't read for prices yet: we list it with a link, nothing more."""

    name: str
    domain: str

    @property
    def url(self) -> str:
        return f"https://{self.domain}"

    @property
    def slug(self) -> str:
        """Its page address, like a followed brand's: "Cotton & Cotton" is cotton-cotton."""
        return re.sub(r"[^a-z0-9]+", "-", self.name.lower()).strip("-")


# Shops that don't list their products in a form we can read, list nothing yet, or price in dollars.
ELSEWHERE: tuple[Elsewhere, ...] = (
    Elsewhere("Khaadi", "pk.khaadi.com"),
    Elsewhere("Sapphire", "pk.sapphireonline.pk"),
    Elsewhere("Bareeze", "www.bareeze.com"),
    Elsewhere("Kayseria", "kayseria.com"),
    Elsewhere("Leisure Club", "leisureclub.pk"),
    Elsewhere("Rang Ja", "www.rangja.com"),
    Elsewhere("Tawakkal", "www.tawakkalfabrics.com"),
    Elsewhere("Cotton & Cotton", "www.cottonandcotton.com"),
    Elsewhere("Mushq", "www.mushq.pk"),
    Elsewhere("Ansab Jahangir", "www.ansabjahangirstudio.com"),
    Elsewhere("Deepak Perwani", "www.deepakperwani.com"),
    Elsewhere("Image", "www.image1993.com"),
    Elsewhere("Hopscotch", "www.hopscotch.pk"),
    Elsewhere("Ittehad", "www.ittehadtextiles.com"),
    Elsewhere("Rastah", "rastah.co"),
    Elsewhere("Zainab Chottani", "zainabchottani.com"),
    Elsewhere("Suffuse", "suffuse.pk"),
    Elsewhere("Rangreza", "rangreza.net"),
    Elsewhere("Zainab Salman", "zainabsalman.com"),
    Elsewhere("Misha Lakhani", "mishalakhani.com"),
    Elsewhere("Sania Maskatiya", "saniamaskatiya.com"),
    Elsewhere("Nida Azwer", "nidaazwer.com"),
    Elsewhere("Saira Shakira", "sairashakira.com"),
    Elsewhere("Salitex", "salitex.com"),
    Elsewhere("Ramsha", "ramsha.com.pk"),
    Elsewhere("Zaaviay", "zaaviay.com"),
    Elsewhere("Tena Durrani", "tenadurrani.com"),
    Elsewhere("Farah Talib Aziz", "www.farahtalibaziz.com"),
    Elsewhere("Mohsin Naveed Ranjha", "www.mohsinnaveedranjha.com"),
    Elsewhere("Aik Atelier", "aikatelier.com"),
    Elsewhere("Imrozia", "imrozia.com"),
    Elsewhere("Faraz Manan", "www.farazmanan.com"),
    Elsewhere("Maahru", "maahru.com"),
    Elsewhere("Riaz Arts", "riazarts.com"),
    Elsewhere("Lakhany", "lakhany.com"),
    Elsewhere("Equator", "www.equatorstores.com"),
)
