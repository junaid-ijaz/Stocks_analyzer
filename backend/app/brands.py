"""The brands we follow. Each runs its shop on Shopify, which lists every product with its price
and, when marked down, its original ("compare at") price at /products.json. Their robots.txt
allows reading it. To add a brand, add it here: slugs are page addresses, so never change one."""

from __future__ import annotations

from dataclasses import dataclass

SECTIONS = ("women", "men", "kids", "shoes", "home")


@dataclass(frozen=True)
class Brand:
    slug: str
    name: str
    domain: str
    sections: tuple[str, ...]  # what it mainly sells, from SECTIONS

    @property
    def url(self) -> str:
        return f"https://{self.domain}"


BRANDS: tuple[Brand, ...] = (
    Brand("gul-ahmed", "Gul Ahmed", "www.gulahmedshop.com", ("women", "men", "kids", "home")),
    Brand("junaid-jamshed", "J.", "www.junaidjamshed.com", ("women", "men", "kids")),
    Brand("alkaram", "Alkaram Studio", "www.alkaramstudio.com", ("women", "men", "home")),
    Brand("limelight", "Limelight", "www.limelight.pk", ("women", "kids")),
    Brand("outfitters", "Outfitters", "outfitters.com.pk", ("women", "men", "kids", "shoes")),
    Brand("nishat-linen", "Nishat Linen", "www.nishatlinen.com", ("women", "men", "home")),
    Brand("zellbury", "Zellbury", "zellbury.com", ("women", "men", "kids", "home")),
    Brand("maria-b", "Maria B", "www.mariab.pk", ("women", "kids")),
    Brand("stylo", "Stylo", "www.stylo.pk", ("shoes", "women")),
    Brand("bata", "Bata", "www.bata.com.pk", ("shoes",)),
    Brand("bonanza-satrangi", "Bonanza Satrangi", "bonanzasatrangi.com", ("women", "men")),
)

BY_SLUG = {b.slug: b for b in BRANDS}
