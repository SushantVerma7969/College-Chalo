"""Exercise the mobile prototype with two tabs and a separate browser profile."""
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright

DIST = Path(__file__).resolve().parents[1] / 'dist'


def click(page, name):
    page.get_by_role('button', name=name, exact=True).click()


def mobile_layout(page, width):
    assert page.evaluate(
        'width => innerWidth === width && document.documentElement.scrollWidth <= width', width
    ), f'The page overflows at {width}px'


def open_planner(page, url, width):
    page.set_viewport_size({'width': width, 'height': 800})
    page.goto(url)
    expect(page).to_have_title('College Chalo | Campus carpool')
    expect(page.get_by_role('heading', name='Your campus. Your carpool.')).to_be_visible()
    pickup = page.get_by_role('combobox', name='Pickup landmark')
    destination = page.get_by_role('combobox', name='Destination')
    expect(pickup.locator('option')).to_have_text(['GBP Crest', 'Modern Valley', 'Amarya'])
    expect(destination.locator('option')).to_have_text(['CU Gate No. 2'])
    pickup.select_option(label='GBP Crest')
    destination.select_option(label='CU Gate No. 2')
    page.get_by_label('Pickup time · IST').fill('08:00')
    mobile_layout(page, width)
    click(page, 'Find a ride')
    expect(page.get_by_role('heading', name='Choose a demo profile')).to_be_visible()


def verify_manifest(page):
    link = page.locator('link[rel="manifest"]')
    expect(link).to_have_attribute('href', './manifest.webmanifest')
    manifest_url = urljoin(page.url, link.get_attribute('href'))
    response = page.request.get(manifest_url)
    assert response.ok
    manifest = response.json()
    assert manifest['name'] == 'College Chalo'
    assert manifest['display'] == 'standalone'
    assert urljoin(manifest_url, manifest['start_url']) == page.url
    assert manifest['icons'], 'The install manifest needs a home-screen icon'
    for icon in manifest['icons']:
        assert page.request.get(urljoin(manifest_url, icon['src'])).ok
    page.wait_for_function('Boolean(navigator.serviceWorker.controller)')


def choose_persona(page, name):
    click(page, name)
    expect(page.get_by_role('heading', name='Available rides')).to_be_visible()
    expect(page.get_by_role('button', name='Find a ride', exact=True)).to_have_attribute(
        'aria-current', 'page'
    )


def offer(page, driver):
    return page.locator('article.ride').filter(has=page.get_by_text(driver, exact=True))


def seats(ride, available):
    expect(ride.get_by_role('list', name='Passenger seats').locator('.seat-available')).to_have_count(
        available
    )


def rehearse(browser, url):
    profile = browser.new_context(has_touch=True)
    driver, passenger = profile.new_page(), profile.new_page()
    outsider = browser.new_page(has_touch=True)
    for page, width, persona in [
        (driver, 430, 'Meera Faculty'),
        (passenger, 390, 'Priya Faculty'),
        (outsider, 360, 'Priya Faculty'),
    ]:
        open_planner(page, url, width)
        choose_persona(page, persona)
        mobile_layout(page, width)
        for item in ['Find a ride', 'Offer a ride', 'My trips', 'Account']:
            expect(page.get_by_role('button', name=item, exact=True)).to_be_visible()
    verify_manifest(passenger)

    click(driver, 'My trips')
    match = offer(passenger, 'Meera')
    expect(match.get_by_text('GBP Crest', exact=True)).to_be_visible()
    expect(match.get_by_text('CU Gate No. 2', exact=True)).to_be_visible()
    expect(match.get_by_text('Faculty driver · Female', exact=True)).to_be_visible()
    seats(match, 2)
    match.get_by_role('button', name='Request one seat', exact=True).click()
    expect(passenger.get_by_text('Pending', exact=True)).to_be_visible()
    passenger.reload()
    expect(passenger.get_by_text('Pending', exact=True)).to_be_visible()
    driver.reload()
    click(driver, 'Accept')
    expect(driver.get_by_text('Female · Booked', exact=True)).to_be_visible()
    seats(offer(driver, 'Meera'), 1)
    passenger.reload()
    expect(passenger.get_by_text('Accepted', exact=True)).to_be_visible()
    mobile_layout(passenger, 390)
    verify_manifest(outsider)
    outsider.context.set_offline(True)
    try:
        outsider.reload()
        seats(offer(outsider, 'Meera'), 2)
    finally:
        outsider.context.set_offline(False)
    click(outsider, 'My trips')
    expect(outsider.get_by_text('Accepted', exact=True)).to_have_count(0)

    passenger.once('dialog', lambda dialog: dialog.accept())
    click(passenger, 'Cancel booking')
    expect(passenger.get_by_text('Cancelled', exact=True)).to_be_visible()
    driver.reload()
    seats(offer(driver, 'Meera'), 2)
    click(passenger, 'Find a ride')
    seats(offer(passenger, 'Meera'), 2)
    click(passenger, 'Switch demo account')
    expect(passenger.get_by_role('heading', name='Choose a demo profile')).to_be_visible()
    choose_persona(passenger, 'Kabir Student')
    expect(offer(passenger, 'Simran')).to_be_visible()
    expect(offer(passenger, 'Meera')).to_have_count(0)
    driver.reload()
    seats(offer(driver, 'Meera'), 2)
    mobile_layout(passenger, 390)


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=str(DIST))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/'
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'), args=['--no-sandbox'])
                rehearse(browser, url)
                browser.close()
        finally:
            server.shutdown()
    print('PASS mobile prototype, install manifest, booking, seat recovery and separate profile')
