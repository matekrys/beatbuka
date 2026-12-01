"""Jedno źródło = jeden moduł z NAME i run(client, env) -> list[CheckResult]."""
from probe.sources import apifootball, oddspapi, sofascore, superbet

SOURCES = [superbet, sofascore, apifootball, oddspapi]
