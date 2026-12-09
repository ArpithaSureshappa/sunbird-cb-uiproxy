jest.mock('../../../src/configs/samlSpProviders.config', () => ({
  buildIgotSpLink: jest.fn(),
}))

import express from 'express'
import supertest from 'supertest'
import { buildIgotSpLink } from '../../../src/configs/samlSpProviders.config'
import { CONSTANTS } from '../../../src/utils/env'
import { samlDeeplink } from '../../../src/publicApi_v8/samlDeeplink'

const mockedBuild = buildIgotSpLink as jest.Mock

function buildApp() {
  const app = express()
  app.use('/public/v8/saml', samlDeeplink)
  return app
}

describe('samlDeeplink', () => {
  afterEach(() => {
    // tslint:disable-next-line: no-any
    (CONSTANTS as any).SAML_SP_DEFAULT_IDP = 'sbi'
  })

  it('redirects to the built SAML login url using the default IdP when none is given', async () => {
    mockedBuild.mockReturnValue('https://kc.example.com/auth?state=1')
    const res = await supertest(buildApp()).get('/public/v8/saml/deeplink')
    expect(res.status).toBe(302)
    expect(res.header.location).toBe('https://kc.example.com/auth?state=1')
    expect(mockedBuild).toHaveBeenCalledWith(CONSTANTS.SAML_SP_DEFAULT_IDP, expect.any(String), expect.any(String))
  })

  it('uses the idp query param over the default when provided', async () => {
    mockedBuild.mockReturnValue('https://kc.example.com/auth?state=2')
    await supertest(buildApp()).get('/public/v8/saml/deeplink?idp=other-idp')
    expect(mockedBuild).toHaveBeenCalledWith('other-idp', expect.any(String), expect.any(String))
  })

  it('returns 400 when there is no idp available at all', async () => {
    // tslint:disable-next-line: no-any
    (CONSTANTS as any).SAML_SP_DEFAULT_IDP = ''
    const res = await supertest(buildApp()).get('/public/v8/saml/deeplink')
    expect(res.status).toBe(400)
    expect(mockedBuild).not.toHaveBeenCalled()
  })

  it('returns 500 when building the deeplink throws', async () => {
    mockedBuild.mockImplementation(() => {
      throw new Error('boom')
    })
    const res = await supertest(buildApp()).get('/public/v8/saml/deeplink')
    expect(res.status).toBe(500)
  })

  describe('mybharat course deeplink', () => {
    const TOC = CONSTANTS.MYBHARAT_PORTAL_HOST + CONSTANTS.MYBHARAT_TOC_PATH

    it('passes the course TOC url as the post-login redirect', async () => {
      mockedBuild.mockReturnValue('https://kc.example.com/auth?state=3')
      const res = await supertest(buildApp())
        .get('/public/v8/saml/deeplink?idp=mybharat&courseId=do_114590707743064064129')
      expect(res.status).toBe(302)
      expect(res.header.location).toBe('https://kc.example.com/auth?state=3')
      expect(mockedBuild).toHaveBeenCalledWith(
        'mybharat', expect.any(String), expect.any(String), TOC + 'do_114590707743064064129')
    })

    it('matches the mybharat idp case-insensitively', async () => {
      mockedBuild.mockReturnValue('https://kc.example.com/auth')
      await supertest(buildApp()).get('/public/v8/saml/deeplink?idp=MyBharat&courseId=do_1')
      expect(mockedBuild).toHaveBeenCalledWith('MyBharat', expect.any(String), expect.any(String), TOC + 'do_1')
    })

    it('uses the normal login flow when mybharat has no courseId', async () => {
      mockedBuild.mockReturnValue('https://kc.example.com/auth')
      const res = await supertest(buildApp()).get('/public/v8/saml/deeplink?idp=mybharat')
      expect(res.status).toBe(302)
      expect(mockedBuild).toHaveBeenCalledWith('mybharat', expect.any(String), expect.any(String))
    })

    it('ignores courseId for other idps', async () => {
      mockedBuild.mockReturnValue('https://kc.example.com/auth')
      await supertest(buildApp()).get('/public/v8/saml/deeplink?idp=sbi&courseId=do_1')
      expect(mockedBuild).toHaveBeenCalledWith('sbi', expect.any(String), expect.any(String))
    })

    it.each([
      'https://evil.example.com',
      'do_1/../../x',
      'do_1?x=1',
      'abc',
      'do_',
    ])('returns 400 for an invalid courseId %p', async (courseId) => {
      const res = await supertest(buildApp())
        .get('/public/v8/saml/deeplink').query({ courseId, idp: 'mybharat' })
      expect(res.status).toBe(400)
      expect(mockedBuild).not.toHaveBeenCalled()
    })

    it('returns 400 when courseId is repeated', async () => {
      const res = await supertest(buildApp())
        .get('/public/v8/saml/deeplink?idp=mybharat&courseId=do_1&courseId=do_2')
      expect(res.status).toBe(400)
    })
  })
})
